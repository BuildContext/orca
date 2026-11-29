import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { IdleShutdownFields, IdleShutdownStatus } from './idle-shutdown-settings'

export const enabled = defineFixture({
  width: 520,
  render: () => (
    <div className="space-y-3 rounded-md border p-3">
      <IdleShutdownStatus
        at={new Date(2026, 10, 29, 16, 30).getTime()}
        busy={false}
        onReset={() => {}}
      />
      <IdleShutdownFields minutes={30} />
    </div>
  )
})
