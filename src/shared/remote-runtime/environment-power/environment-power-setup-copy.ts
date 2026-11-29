// @protected-copy scope=file
type SetupText =
  | 'preset'
  | 'custom'
  | 'azure.title'
  | 'azure.help'
  | 'azure.subscription'
  | 'azure.group'
  | 'azure.name'
  | 'ai.local'
  | 'ai.failed'
  | 'ai.setup'
  | 'ai.apply'
  | 'ai.imported'
  | 'ai.waiting'
  | 'ai.invalid'
  | 'ai.help'

export function powerSetupText(
  t: (key: string, fallback: string) => string,
  text: SetupText
): string {
  switch (text) {
    case 'preset':
      return t('environmentPower.preset', 'Power provider')
    case 'custom':
      return t('environmentPower.custom', 'Custom command')
    case 'azure.title':
      return t('environmentPower.azure.title', 'Azure VM')
    case 'azure.help':
      return t(
        'environmentPower.azure.help',
        'Uses the Azure CLI on this computer. Stop deallocates the VM to stop compute charges; storage charges may continue.'
      )
    case 'azure.subscription':
      return t('environmentPower.azure.subscription', 'Subscription ID or name')
    case 'azure.group':
      return t('environmentPower.azure.group', 'Resource group')
    case 'azure.name':
      return t('environmentPower.azure.name', 'Virtual machine name')
    case 'ai.local':
      return t('environmentPower.ai.local', 'Open a local workspace to set up power with an agent.')
    case 'ai.failed':
      return t(
        'environmentPower.ai.failed',
        'Could not start setup. Reopen power settings and try again.'
      )
    case 'ai.setup':
      return t('environmentPower.ai.setup', 'Set up with AI')
    case 'ai.apply':
      return t('environmentPower.ai.apply', 'Use agent draft')
    case 'ai.imported':
      return t(
        'environmentPower.ai.imported',
        'Agent draft filled in. Review the commands before saving.'
      )
    case 'ai.waiting':
      return t('environmentPower.ai.waiting', 'Waiting for the agent’s draft…')
    case 'ai.invalid':
      return t('environmentPower.ai.invalid', 'The draft is not a valid set of commands yet.')
    case 'ai.help':
      return t(
        'environmentPower.ai.help',
        'Your default agent proposes commands in a local workspace. Only you can approve them.'
      )
  }
}
