// Scratch rig: `codex app-server` that streams one long reply in bursts like the real one (~50 deltas/s, ~6 per write).
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'

if (process.argv.includes('--version')) {
  process.stdout.write('codex-cli 0.172.0\n')
  process.exit(0)
}
if (!process.argv.includes('app-server')) {
  process.stderr.write(`unsupported: ${process.argv.slice(2).join(' ')}\n`)
  process.exit(2)
}
const threadId = randomUUID()
const line = (frame) => `${JSON.stringify(frame)}\n`
const send = (frame) => process.stdout.write(line(frame))
const notify = (method, params) => send({ method, params: { threadId, ...params } })
let streaming = null

function endTurn(turnId, status) {
  notify('thread/status/changed', { status: { type: 'idle' } })
  notify('turn/completed', { turn: { id: turnId, status } })
}

function runTurn(turnId, clientUserMessageId) {
  notify('thread/status/changed', { status: { type: 'active' } })
  notify('turn/started', { turn: { id: turnId, status: 'inProgress' } })
  const echo = { type: 'userMessage', id: randomUUID(), clientId: clientUserMessageId, content: [] }
  notify('item/started', { turnId, item: echo })
  notify('item/completed', { turnId, item: echo })
  const itemId = `msg_${randomUUID()}`
  notify('item/started', { turnId, item: { type: 'agentMessage', id: itemId, text: '' } })
  const until = Date.now() + Number(process.env.FG_STREAM_MS ?? 150_000)
  const burst = Number(process.env.FG_CODEX_BURST ?? 6)
  let n = 0
  let text = ''
  const tick = setInterval(() => {
    let chunk = ''
    for (let i = 0; i < burst; i++) {
      n += 1
      const delta = ` #${n}# @t=${Date.now()}@ tok`
      text += delta
      chunk += line({ method: 'item/agentMessage/delta', params: { threadId, turnId, itemId, delta } })
    }
    process.stdout.write(chunk)
    if (Date.now() < until) {
      return
    }
    clearInterval(tick)
    streaming = null
    notify('item/completed', { turnId, item: { type: 'agentMessage', id: itemId, text } })
    endTurn(turnId, 'completed')
  }, Number(process.env.FG_CODEX_BURST_MS ?? 120))
  streaming = { tick, turnId }
}

createInterface({ input: process.stdin }).on('line', (raw) => {
  let frame
  try {
    frame = JSON.parse(raw)
  } catch {
    return
  }
  if (frame.method === undefined || frame.id === undefined) {
    return
  }
  const reply = (result) => send({ id: frame.id, result })
  switch (frame.method) {
    case 'thread/start':
    case 'thread/resume':
      return reply({ thread: { id: threadId }, model: 'fleet-model' })
    case 'turn/start':
      {
        const turnId = randomUUID()
        reply({ turn: { id: turnId, status: 'inProgress' } })
        return void runTurn(turnId, frame.params?.clientUserMessageId)
      }
    case 'turn/interrupt':
      reply({})
      if (streaming) {
        clearInterval(streaming.tick)
        endTurn(streaming.turnId, 'interrupted')
        streaming = null
      }
      return
    case 'model/list':
      return reply({ data: [{ model: 'fleet-model', displayName: 'Fleet model', isDefault: true, supportedReasoningEfforts: [] }], nextCursor: null })
    case 'config/read':
      return reply({ config: {} })
    case 'account/read':
      return reply({ account: null, requiresOpenaiAuth: false })
    case 'skills/list':
      return reply({ data: [] })
    case 'thread/backgroundTerminals/list':
    case 'thread/turns/list':
      return reply({ data: [], nextCursor: null })
    case 'initialize':
    case 'skills/extraRoots/set':
      return reply({})
    default:
      send({ id: frame.id, error: { code: -32601, message: 'method not found' } })
  }
})
process.stdin.on('end', () => process.exit(0))
