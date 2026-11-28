import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { writeSecureFile } from '../../secure-storage/secure-file'
import { removeTempDirs } from '../../testing/remove-temp-dirs.test-support'
import { encodePairingOffer } from '../pairing/pairing'
import {
  executeEnvironmentPowerCommand,
  type PowerConfigSaveArgs
} from './runtime-environment-power-operations'
import {
  addEnvironmentFromPairingCode,
  removeEnvironment,
  replaceEnvironmentPairing
} from './runtime-environment-store-operations'

let root: string
let file: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orca-power-records-'))
  file = join(root, 'orca-environment-power.json')
})
afterEach(() => removeTempDirs([root]))

const offer = {
  v: 2 as const,
  endpoint: 'wss://host.example/runtime',
  publicKeyB64: Buffer.alloc(32, 1).toString('base64'),
  deviceToken: 'test-token',
  pairedDeviceId: 'test-client'
}

function pair() {
  const { id: environmentId, createdAt } = addEnvironmentFromPairingCode(root, {
    name: 'Test host',
    pairingCode: encodePairingOffer(offer),
    now: 100
  })
  const command = (action: string) => ({ program: '/fake-vm', args: [action] })
  return {
    environmentId,
    createdAt,
    pairingPublicKeyB64: offer.publicKeyB64,
    expectedRevision: null,
    consent: true,
    config: {
      commands: { start: command('start'), stop: command('stop'), status: command('status') },
      passEnv: [],
      autoWakeOnOpen: false,
      phone: { wake: false, stop: false }
    }
  }
}

function readEnvironmentPower(userDataPath: string, id: string) {
  const reply = executeEnvironmentPowerCommand({
    operation: 'readEnvironmentPower',
    args: [userDataPath, id]
  })
  if (reply.operation !== 'readEnvironmentPower') {
    throw new Error('Expected power settings')
  }
  return reply.value
}

function saveEnvironmentPowerConfig(userDataPath: string, binding: PowerConfigSaveArgs) {
  const reply = executeEnvironmentPowerCommand({
    operation: 'saveEnvironmentPowerConfig',
    args: [userDataPath, binding]
  })
  if (reply.operation !== 'saveEnvironmentPowerConfig') {
    throw new Error('Expected saved record')
  }
  return reply.value
}

it('edits only the bound record, including when unpairing', () => {
  const binding = pair()
  const opaque = '{ "futureKind" : [1e1,  "\\u0061"] }'
  writeSecureFile(file, `{"version":1,"servers":[${opaque}]}`, { ownerOnly: true })
  saveEnvironmentPowerConfig(root, binding)
  expect(readFileSync(file, 'utf8')).toContain(opaque)
  expect(readEnvironmentPower(root, binding.environmentId)?.consent).toBe('granted')
  removeEnvironment(root, binding.environmentId)
  const after = readFileSync(file, 'utf8')
  expect(after).toContain(opaque)
  expect(JSON.parse(after).servers).toEqual([JSON.parse(opaque)])
})

it('cannot read or overwrite a future version, even on unpair', () => {
  const binding = pair()
  const future = '{"version":2,"servers":[],"new":true}'
  writeSecureFile(file, future, { ownerOnly: true })
  expect(() => readEnvironmentPower(root, binding.environmentId)).toThrow()
  expect(() => saveEnvironmentPowerConfig(root, binding)).toThrow()
  removeEnvironment(root, binding.environmentId)
  expect(readFileSync(file, 'utf8')).toBe(future)
})

it('disarms commands after re-pairing and ignores another creation of the same id', () => {
  const binding = pair()
  const record = saveEnvironmentPowerConfig(root, binding)
  replaceEnvironmentPairing(
    root,
    binding.environmentId,
    {
      ...offer,
      publicKeyB64: Buffer.alloc(32, 2).toString('base64')
    },
    { now: 200 }
  )
  expect(readEnvironmentPower(root, binding.environmentId)?.consent).toBe('required')
  writeSecureFile(file, JSON.stringify({ version: 1, servers: [{ ...record, createdAt: 99 }] }), {
    ownerOnly: true
  })
  expect(readEnvironmentPower(root, binding.environmentId)).toBeNull()
})
