import { powerSetupText } from '../../../../../../shared/remote-runtime/environment-power/environment-power-setup-copy'
import { useId } from 'react'
import type { AzureVmTarget } from './azure-vm-power-preset'
import { useTranslate } from '@/i18n/use-translate'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'

export function AzureVmPowerFields({
  target,
  program
}: {
  target: AzureVmTarget | null
  program: string
}) {
  const id = useId()
  const t = useTranslate()
  return (
    <div className="space-y-3">
      <p className="text-settings-detail text-muted-foreground">
        {powerSetupText(t, 'azure.help')}
      </p>
      <input type="hidden" name="azure-program" value={program} />
      {(
        [
          ['subscription', powerSetupText(t, 'azure.subscription')],
          ['group', powerSetupText(t, 'azure.group')],
          ['name', powerSetupText(t, 'azure.name')]
        ] as const
      ).map(([field, label]) => (
        <div key={field} className="space-y-1">
          <Label variant="settings" htmlFor={`${id}-${field}`}>
            {label}
          </Label>
          <Input
            id={`${id}-${field}`}
            name={`azure-${field}`}
            required
            pattern=".*\S.*"
            defaultValue={target?.[field] ?? ''}
            spellCheck={false}
          />
        </div>
      ))}
    </div>
  )
}
