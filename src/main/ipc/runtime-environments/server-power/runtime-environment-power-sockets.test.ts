import { once } from 'node:events'
import { expect, it } from 'vitest'
import { type WebSocket, WebSocketServer } from 'ws'
import { generateKeyPair } from '../../../../shared/remote-runtime/e2ee/node/e2ee-crypto'
import {
  createEnvironmentFromPairingOffer,
  getPreferredPairedRuntimeConnection
} from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  closeRemoteRuntimeRequestConnection,
  sendRemoteRuntimeConnectionRequest,
  sendRemoteRuntimeSharedControlRequest
} from '../connections/runtime-environment-request-connections'
import { createEnvironmentPowerEntry, type PowerEntry } from './runtime-environment-power-entry'

it('confirmed off terminates both inherited TCP sockets even when the controller was already holding', async ({
  signal
}) => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  const id = 'test-power-sockets'
  let entry: PowerEntry | undefined
  try {
    await once(server, 'listening', { signal })
    const address = server.address()
    if (!address || typeof address === 'string') {
      throw new Error('Expected a loopback TCP address')
    }
    const publicKeyB64 = Buffer.from(generateKeyPair().publicKey).toString('base64')
    const environment = createEnvironmentFromPairingOffer({
      id,
      name: 'Fake server',
      now: 1,
      offer: { v: 2, endpoint: `ws://127.0.0.1:${address.port}`, publicKeyB64, deviceToken: 'test' }
    })
    const pairing = getPreferredPairedRuntimeConnection(environment)
    const peers: WebSocket[] = []
    for (const send of [
      sendRemoteRuntimeConnectionRequest,
      sendRemoteRuntimeSharedControlRequest
    ]) {
      const accepted = once(server, 'connection', { signal })
      void send(id, pairing, 'status.get', {}, 30_000).catch(() => {})
      const [peer] = await accepted
      await once(peer, 'message', { signal })
      peers.push(peer)
    }
    // Both transports predate loading the persisted off marker. Neither peer answers Orca's hello.
    const fakeCommand = { program: process.execPath, args: ['-p', '"off"'] }
    entry = createEnvironmentPowerEntry(
      {
        environmentId: id,
        createdAt: 1,
        revision: 1,
        consentedAt: 2,
        confirmedOffAt: 3,
        pairingPublicKeyB64: publicKeyB64,
        commands: { status: fakeCommand, start: fakeCommand, stop: fakeCommand },
        passEnv: [],
        autoWakeOnOpen: false,
        phone: { wake: false, stop: false }
      },
      'granted',
      environment,
      () => true,
      async () => {}
    )
    const closed = Promise.all(peers.map((peer) => once(peer, 'close', { signal })))
    expect((await entry.controller.stop('settings')).phase).toBe('off')
    expect((await closed).map(([code]) => code)).toEqual([1006, 1006])
    expect(server.clients.size).toBe(0)
  } finally {
    entry?.controller.dispose()
    closeRemoteRuntimeRequestConnection(id)
    for (const peer of server.clients) {
      peer.terminate()
    }
    const closed = once(server, 'close')
    server.close()
    await closed
  }
})
