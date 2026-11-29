import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { useTranslate } from '@/i18n/use-translate'
import { getServerHoldSearchEntry } from './server-hold-search'

type ServerHoldExperimentalSettingProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function ServerHoldExperimentalSetting({
  settings,
  updateSettings
}: ServerHoldExperimentalSettingProps): React.JSX.Element {
  const t = useTranslate()
  const entry = getServerHoldSearchEntry()
  const enabled = settings.experimentalServerHold === true

  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={entry.keywords}
      className="max-w-none space-y-4 py-3"
      id="experimental-server-hold"
    >
      <div className="flex max-w-3xl items-start justify-between gap-4">
        <div className="min-w-0 shrink space-y-0.5">
          <Label>{entry.title}</Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.settings.serverHoldExperimentalSetting.description',
              'Lets this desktop start and stop paired servers (for example an Azure VM), wake one when you open its workspace, and shut it down when idle. Applies right away. Turning it off stops power management immediately; saved server power settings stay on disk untouched.'
            )}
          </p>
        </div>
        <Switch
          checked={enabled}
          aria-label={t(
            'auto.components.settings.serverHoldExperimentalSetting.toggleLabel',
            'Toggle server hold'
          )}
          onCheckedChange={() => updateSettings({ experimentalServerHold: !enabled })}
        />
      </div>
    </SearchableSetting>
  )
}
