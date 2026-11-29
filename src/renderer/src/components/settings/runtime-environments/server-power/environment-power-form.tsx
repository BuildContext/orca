import { IdleShutdownFields } from './idle-shutdown-settings'
import { powerSetupText } from '../../../../../../shared/remote-runtime/environment-power/environment-power-setup-copy'
// @protected-copy: the consent dialog uses these names to distinguish start, stop and status argv.
import { useId, useState } from 'react'
import type { EnvironmentPowerConfig } from '../../../../../../shared/remote-runtime/host-store/runtime-environment-power-records'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { Input } from '../../../ui/input'
import { Label } from '../../../ui/label'
import { Textarea } from '../../../ui/textarea'
import { Switch } from '../../../ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { AzureVmPowerFields } from './azure-vm-power-fields'
import { azureVmCommands, azureVmTarget } from './azure-vm-power-preset'

export const powerCommands = ['status', 'start', 'stop'] as const

type CommandName = (typeof powerCommands)[number]

export function powerCommandLabel(command: CommandName, t: Translate): string {
  switch (command) {
    case 'status':
      return t('environmentPower.statusCommand', 'Status command')
    case 'start':
      return t('environmentPower.startCommand', 'Start command')
    case 'stop':
      return t('environmentPower.stopCommand', 'Stop command')
  }
}

function formatArg(arg: string): string {
  return arg === '' || /[\r\n]/.test(arg) || arg.startsWith('"') ? JSON.stringify(arg) : arg
}

export function readPowerPermissions(fields: FormData): Omit<EnvironmentPowerConfig, 'commands'> {
  return {
    passEnv: String(fields.get('passEnv') ?? '')
      .split('\n')
      .filter(Boolean),
    autoWakeOnOpen: fields.has('autoWakeOnOpen'),
    ...(fields.has('idleShutdownMinutes')
      ? { idleShutdownMinutes: Number(fields.get('idleShutdownMinutes')) }
      : {}),
    phone: { wake: fields.has('phoneWake'), stop: fields.has('phoneStop') }
  }
}

export function readPowerForm(form: HTMLFormElement, t: Translate): EnvironmentPowerConfig {
  const fields = new FormData(form)
  const field = (name: string) => String(fields.get(name) ?? '')
  const lines = (name: string) => (field(name) === '' ? [] : field(name).split('\n'))
  const readCommand = (name: CommandName) => ({
    program: field(`${name}-program`),
    args: lines(`${name}-args`).map((line) => {
      if (!line.startsWith('"')) {
        return line
      }
      try {
        const value: unknown = JSON.parse(line)
        if (typeof value === 'string') {
          return value
        }
      } catch {
        // The input is otherwise literal; only lines starting with a quote need JSON decoding.
      }
      throw new Error(
        t(
          'environmentPower.invalidArgument',
          'An argument starting with a double quote must be a valid JSON string.'
        )
      )
    })
  })
  return {
    commands:
      field('power-preset') === 'azure'
        ? azureVmCommands(
            {
              subscription: field('azure-subscription').trim(),
              group: field('azure-group').trim(),
              name: field('azure-name').trim()
            },
            field('azure-program')
          )
        : {
            start: readCommand('start'),
            stop: readCommand('stop'),
            status: readCommand('status')
          },
    ...readPowerPermissions(fields)
  }
}

function PowerPermission({
  name,
  label,
  description,
  enabled
}: {
  name: string
  label: string
  description: string
  enabled?: boolean
}) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-3 border-t pt-3">
      <div className="space-y-1">
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {description}
        </p>
      </div>
      <Switch
        id={id}
        name={name}
        aria-describedby={`${id}-help`}
        defaultChecked={enabled ?? false}
      />
    </div>
  )
}

export function EnvironmentPowerFields({
  config
}: {
  config: EnvironmentPowerConfig | null
}): React.JSX.Element {
  const t = useTranslate()
  const id = useId()
  const target = config ? azureVmTarget(config.commands) : null
  const [preset, setPreset] = useState(!config || target ? 'azure' : 'custom')
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label htmlFor={`${id}-preset`}>{powerSetupText(t, 'preset')}</Label>
        <Select name="power-preset" value={preset} onValueChange={setPreset}>
          <SelectTrigger id={`${id}-preset`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="azure">{powerSetupText(t, 'azure.title')}</SelectItem>
            <SelectItem value="custom">{powerSetupText(t, 'custom')}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <fieldset hidden={preset !== 'azure'} disabled={preset !== 'azure'}>
        <AzureVmPowerFields
          target={target}
          program={target && config ? config.commands.start.program : 'az'}
        />
      </fieldset>
      <fieldset hidden={preset !== 'custom'} disabled={preset !== 'custom'} className="space-y-3">
        <p className="text-xs text-muted-foreground">
          {t(
            'environmentPower.argumentHelp',
            'Enter one argument per line, without shell quoting. Use a JSON string for an empty or multiline argument, or one beginning with a double quote.'
          )}
        </p>
        {powerCommands.map((name) => (
          <fieldset className="min-w-0 space-y-2" key={name}>
            <legend className="text-sm font-medium">{powerCommandLabel(name, t)}</legend>
            {name === 'status' ? (
              <p className="text-xs text-muted-foreground">
                {t(
                  'environmentPower.statusOutput',
                  'Print exactly one line: on, off, starting, stopping, or unknown.'
                )}
              </p>
            ) : null}
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label variant="settings" htmlFor={`${id}-${name}-program`}>
                  {t('environmentPower.program', 'Program')}
                </Label>
                <Input
                  id={`${id}-${name}-program`}
                  name={`${name}-program`}
                  variant="code"
                  required
                  spellCheck={false}
                  defaultValue={config?.commands[name].program ?? ''}
                />
              </div>
              <div className="space-y-1">
                <Label variant="settings" htmlFor={`${id}-${name}-args`}>
                  {t('environmentPower.arguments', 'Arguments')}
                </Label>
                <Textarea
                  id={`${id}-${name}-args`}
                  name={`${name}-args`}
                  variant="code"
                  rows={2}
                  spellCheck={false}
                  defaultValue={config?.commands[name].args.map(formatArg).join('\n') ?? ''}
                />
              </div>
            </div>
          </fieldset>
        ))}
      </fieldset>
      <div className="space-y-1 border-t pt-3">
        <Label htmlFor={`${id}-env`}>
          {t('environmentPower.passEnv', 'Additional environment variables')}
        </Label>
        <p className="text-xs text-muted-foreground">
          {t(
            'environmentPower.passEnvHelp',
            'Enter names only, one per line. The commands inherit their values from this computer.'
          )}
        </p>
        <Textarea
          id={`${id}-env`}
          name="passEnv"
          variant="code"
          rows={2}
          spellCheck={false}
          defaultValue={config?.passEnv.join('\n') ?? ''}
        />
      </div>
      <IdleShutdownFields minutes={config?.idleShutdownMinutes} />
      <PowerPermission
        name="autoWakeOnOpen"
        label={t('environmentPower.autoWake', 'Start when opening a workspace')}
        description={t(
          'environmentPower.autoWakeHelp',
          'Opening a workspace can start this server and incur provider charges. Restoring a session will not start it.'
        )}
        enabled={config?.autoWakeOnOpen}
      />
      <PowerPermission
        name="phoneWake"
        label={t('environmentPower.phoneWake', 'Start from phone')}
        description={t(
          'environmentPower.phoneWakeHelp',
          'Allow a phone paired directly with this desktop to start this server.'
        )}
        enabled={config?.phone.wake}
      />
      <PowerPermission
        name="phoneStop"
        label={t('environmentPower.phoneStop', 'Stop from phone')}
        description={t(
          'environmentPower.phoneStopHelp',
          'Allow that phone to shut down this server, interrupting sessions in every workspace.'
        )}
        enabled={config?.phone.stop}
      />
    </div>
  )
}
