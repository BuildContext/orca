import { defineFixture } from '@/component-fixtures/component-fixture'
import { ServerPowerRecoveryCard, type PowerRecoveryStage } from './ServerPowerRecoveryCard'

function phase(stage: PowerRecoveryStage) {
  return defineFixture({
    width: 520,
    render: () => (
      <div className="relative h-24">
        <ServerPowerRecoveryCard
          host="Build server"
          stage={stage}
          power={{
            phase:
              stage === 'connecting' || stage === 'connected'
                ? 'on'
                : stage === 'failed'
                  ? 'off'
                  : stage,
            consent: 'granted',
            autoWakeOnOpen: false,
            observedAt: 1,
            ...(stage === 'failed'
              ? { failure: { stage: 'readiness', reason: 'still-off', at: 1 } }
              : {})
          }}
          onStart={() => {}}
        />
      </div>
    )
  })
}
export const off = phase('off')
export const starting = phase('starting')
export const waiting = phase('waiting-for-server')
export const connecting = phase('connecting')
export const connected = phase('connected')
export const stopping = phase('stopping')
export const failed = phase('failed')
