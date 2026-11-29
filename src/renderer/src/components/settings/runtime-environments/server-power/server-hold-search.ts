import type { SettingsSearchEntry } from '../../search/settings-search'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../../search/settings-search-keywords'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'

export const getServerHoldSearchEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('auto.components.settings.serverHold.search.title', 'Server hold'),
  description: translate(
    'auto.components.settings.serverHold.search.description',
    'Start, stop and automatically shut down paired servers to save cloud cost.'
  ),
  keywords: [
    ...translateSearchKeyword(
      'auto.components.settings.experimental.search.0d24759f14',
      'experimental'
    ),
    ...translateSearchKeyword('auto.components.settings.serverHold.search.keywordServer', 'server'),
    ...translateSearchKeyword('auto.components.settings.serverHold.search.keywordPower', 'power'),
    ...translateSearchKeyword(
      'auto.components.settings.serverHold.search.keywordShutdown',
      'shutdown'
    ),
    ...translateSearchKeyword('auto.components.settings.serverHold.search.keywordWake', 'wake'),
    ...translateSearchKeyword('auto.components.settings.serverHold.search.keywordAzure', 'azure')
  ],
  targetSectionId: 'experimental-server-hold'
}))
