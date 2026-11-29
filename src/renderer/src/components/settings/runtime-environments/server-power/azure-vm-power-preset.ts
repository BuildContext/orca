import type { EnvironmentPowerConfig } from '../../../../../../shared/remote-runtime/host-store/runtime-environment-power-records'

type Commands = EnvironmentPowerConfig['commands']
export type AzureVmTarget = { subscription: string; group: string; name: string }

// Azure reports provisioning and agent statuses too. Only PowerState describes VM power.
const AZURE_POWER_QUERY =
  "instanceView.statuses[?starts_with(code, 'PowerState/')].code | [0] | " +
  "(@ == 'PowerState/running' && 'on') || ((@ == 'PowerState/deallocated' || @ == 'PowerState/stopped') && 'off') || " +
  "(@ == 'PowerState/starting' && 'starting') || ((@ == 'PowerState/stopping' || @ == 'PowerState/deallocating') && 'stopping') || 'unknown'"

export function azureVmCommands(target: AzureVmTarget, program = 'az'): Commands {
  const args = [
    `--subscription=${target.subscription}`,
    `--resource-group=${target.group}`,
    `--name=${target.name}`
  ]
  return {
    status: {
      program,
      args: ['vm', 'get-instance-view', ...args, '--query', AZURE_POWER_QUERY, '--output', 'tsv']
    },
    start: { program, args: ['vm', 'start', ...args] },
    stop: { program, args: ['vm', 'deallocate', ...args] }
  }
}

/** Only exact templates reopen as a preset: a custom flag, command or query must never disappear. */
export function azureVmTarget(commands: Commands): AzureVmTarget | null {
  const { program, args } = commands.start
  if (!/^(?:.*[/\\])?az(?:\.cmd|\.exe|\.bat)?$/i.test(program) || args.length !== 5) {
    return null
  }
  const target = {
    subscription: args[2].slice('--subscription='.length),
    group: args[3].slice('--resource-group='.length),
    name: args[4].slice('--name='.length)
  }
  const expected = azureVmCommands(target, program)
  for (const op of ['status', 'start', 'stop'] as const) {
    const actual = commands[op]
    if (
      actual.program !== program ||
      actual.args.length !== expected[op].args.length ||
      !actual.args.every((arg, i) => arg === expected[op].args[i])
    ) {
      return null
    }
  }
  return target
}
