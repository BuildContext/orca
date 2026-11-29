import { defineFixture } from '@/component-fixtures/component-fixture'
import { WorkspacePowerStartDialog } from './WorkspacePowerStartDialog'

export const manualWake = defineFixture({
  width: 480,
  render: () => <WorkspacePowerStartDialog host="Build server" onYes={() => {}} onNo={() => {}} />
})
