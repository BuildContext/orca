import { defineFixture } from '../../../component-fixtures/component-fixture'
import { RuntimeHostStatusRow } from './RuntimeHostStatusRow'

export const held = defineFixture({
  width: 360,
  render: () => (
    <RuntimeHostStatusRow
      label="Build server"
      state="reconnecting"
      holdReason="Server intentionally stopped"
      diagnostics={{
        state: 'reconnecting',
        reconnectAttempt: 17,
        pendingRequestCount: 0,
        subscriptionCount: 1,
        lastConnectedAt: null,
        lastClose: null,
        lastError: null
      }}
    />
  )
})
