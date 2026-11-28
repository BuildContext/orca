import type * as core from './runtime-environment-power-operations'
import type { EnvironmentPowerRecord } from './runtime-environment-power-records'
import { submitEnvironmentStoreCommand } from './runtime-environment-store-worker-client'

export async function readEnvironmentPower(
  userDataPath: string,
  environmentId: string
): Promise<core.EnvironmentPowerReadResult> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'readEnvironmentPower',
    args: [userDataPath, environmentId]
  })
  if (reply.operation !== 'readEnvironmentPower') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function saveEnvironmentPowerConfig(
  userDataPath: string,
  config: core.PowerConfigSaveArgs
): Promise<EnvironmentPowerRecord> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'saveEnvironmentPowerConfig',
    args: [userDataPath, config]
  })
  if (reply.operation !== 'saveEnvironmentPowerConfig') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function setEnvironmentPowerConfirmedOff(
  userDataPath: string,
  confirmation: core.PowerConfirmedOffArgs
): Promise<EnvironmentPowerRecord> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'setEnvironmentPowerConfirmedOff',
    args: [userDataPath, confirmation]
  })
  if (reply.operation !== 'setEnvironmentPowerConfirmedOff') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function removeEnvironmentPower(
  userDataPath: string,
  removal: core.PowerRemoveArgs
): Promise<void> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'removeEnvironmentPower',
    args: [userDataPath, removal]
  })
  if (reply.operation !== 'removeEnvironmentPower') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}
