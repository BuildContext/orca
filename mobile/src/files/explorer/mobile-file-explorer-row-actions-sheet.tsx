import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Copy, CopyPlus, Edit3, FilePlus2, FolderPlus, Share, Trash2 } from 'lucide-react-native'
import { BottomDrawer } from '../../components/bottom-drawer/BottomDrawer'
import {
  ActionSheetContent,
  type ActionSheetAction
} from '../../components/sheets/ActionSheetModal'
import { ConfirmContent } from '../../components/sheets/ConfirmModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useClipboardWriter } from '../../platform/clipboard/clipboard'
import { triggerError, triggerSuccess } from '../../platform/haptics/haptics'
import { useHostMutation } from '../../query/host-mutation'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { TreeNode } from './file-tree'
import {
  duplicateExplorerFile,
  explorerCopy,
  explorerCreate,
  explorerDelete,
  explorerRename,
  type ExplorerTarget
} from './mobile-file-explorer-mutations'
import { useMobileFileExplorerShare } from './use-mobile-file-explorer-share'

type CreateKind = 'file' | 'folder'

// The name field's sheet loads on first use: its text field and header would otherwise ride along with every page that shows Files.
// Started when a menu opens, so the sheet is ready by the time Rename or New is tapped; the import resolves once.
export const preloadNameSheet = () => import('./mobile-file-explorer-name-sheet')
const NameSheet = lazy(() => preloadNameSheet().then(({ NameSheet }) => ({ default: NameSheet })))

export type SheetView =
  | { kind: 'menu'; node: TreeNode }
  | { kind: 'create'; parent: string; type: CreateKind }
  | { kind: 'rename'; node: TreeNode }
  | { kind: 'delete'; node: TreeNode }

export type ExplorerWrites = {
  hostId: string
  client: RpcClient | null
  target: ExplorerTarget
  /** The host takes these writes from a phone; older hosts get the copy actions only. */
  canMutate: boolean
  /** `shown`: its sheet is still up, so the user still waits on it (a new file then opens). */
  onCreated: (relativePath: string, kind: CreateKind, shown: boolean) => void
  onMoved: (from: string, to: string) => void
  onRemoved: (relativePath: string) => void
  showToast: (message: string) => void
}

/** Which row's actions are open, the root's New File/New Folder, and the one drawer that shows them. */
export function useMobileFileExplorerRowActions(writes: ExplorerWrites) {
  const t = useMobileTranslation()
  const { hostId, client, target, canMutate, onRemoved, showToast } = writes
  // Held with the workspace it was opened for, so a sheet never writes into the next workspace shown.
  const scope = JSON.stringify([hostId, target])
  const [opened, setOpened] = useState<{ scope: string; view: SheetView } | null>(null)
  const view = opened?.scope === scope ? opened.view : null
  const sharing = useMobileFileExplorerShare(target.worktree, showToast)
  const close = () => {
    sharing?.cancel()
    setOpened(null)
  }
  // Another action from the menu abandons a Share still downloading, so it can't close the newer sheet.
  const open = (next: SheetView) => {
    sharing?.cancel()
    setOpened({ scope, view: next })
  }
  const host = { hostId, client }
  // Every write lives as long as the explorer, so a lost reply is still settled after its sheet closes.
  const copy = useHostMutation(explorerCopy, host)
  const remove = useHostMutation(explorerDelete, host)
  const create = useHostMutation(explorerCreate, host)
  const rename = useHostMutation(explorerRename, host)

  const duplicate = (node: TreeNode) => {
    close()
    if (!client) {
      return
    }
    void duplicateExplorerFile(client, (vars) => copy.mutate(vars), target, node).then(
      () => triggerSuccess(),
      (error: unknown) => {
        triggerError()
        showToast(
          t(
            'files.fileExplorerRowActions.duplicateFailed',
            "Couldn't duplicate {{name}}. {{reason}}",
            {
              name: node.name,
              reason: error instanceof Error ? error.message : ''
            }
          ).trim()
        )
      }
    )
  }

  const deleteNode = (node: TreeNode) => {
    close()
    const isDirectory = node.kind === 'directory'
    void remove.mutate({ target, relativePath: node.relativePath, isDirectory }).then(
      () => {
        triggerSuccess()
        onRemoved(node.relativePath)
      },
      (error: unknown) => {
        triggerError()
        showToast(
          t('files.fileExplorerRowActions.deleteFailed', "Couldn't delete {{name}}. {{reason}}", {
            name: node.name,
            reason: error instanceof Error ? error.message : ''
          }).trim()
        )
      }
    )
  }

  let content: ReactNode = null
  if (view?.kind === 'menu') {
    content = (
      <RowActionsMenu
        node={view.node}
        canMutate={canMutate}
        blockedOffline={copy.blockedOffline}
        share={
          sharing && view.node.kind !== 'directory'
            ? {
                loading: sharing.sharing === view.node.relativePath,
                onPress: () => sharing.share(view.node, () => setOpened(null))
              }
            : null
        }
        onOpen={open}
        onDuplicate={duplicate}
        onClose={close}
      />
    )
  } else if (view?.kind === 'create' || view?.kind === 'rename') {
    content = (
      <Suspense fallback={null}>
        <NameSheet view={view} writes={writes} create={create} rename={rename} onClose={close} />
      </Suspense>
    )
  } else if (view?.kind === 'delete') {
    const { node } = view
    content = (
      <ConfirmContent
        title={t('files.fileExplorerRowActions.deleteTitle', 'Delete {{name}}?', {
          name: node.name
        })}
        message={
          node.kind === 'directory'
            ? t(
                'files.fileExplorerRowActions.deleteFolderDetail',
                'This permanently deletes the folder and its contents. This cannot be undone.'
              )
            : t(
                'files.fileExplorerRowActions.deleteFileDetail',
                'This permanently deletes the file. This cannot be undone.'
              )
        }
        confirmLabel={t('common.delete', 'Delete')}
        destructive
        onCancel={close}
        onConfirm={() => deleteNode(node)}
      />
    )
  }

  return {
    openRowActions: (node: TreeNode) => {
      if (canMutate) {
        void preloadNameSheet()
      }
      open({ kind: 'menu', node })
    },
    /** Null when the host takes no writes from a phone. */
    openCreate: canMutate
      ? (type: CreateKind, parent: string) => open({ kind: 'create', parent, type })
      : null,
    rowActionsSheet: (
      <BottomDrawer visible={view != null} onClose={close}>
        {content}
      </BottomDrawer>
    )
  }
}

/** A long-pressed row's actions, named like the desktop File Explorer menu. */
function RowActionsMenu({
  node,
  canMutate,
  blockedOffline,
  share,
  onOpen,
  onDuplicate,
  onClose
}: {
  node: TreeNode
  canMutate: boolean
  blockedOffline: boolean
  /** Null for folders and on shells that can't share. */
  share: { loading: boolean; onPress: () => void } | null
  onOpen: (view: SheetView) => void
  onDuplicate: (node: TreeNode) => void
  onClose: () => void
}) {
  const t = useMobileTranslation()
  const clipboard = useClipboardWriter()
  const isDirectory = node.kind === 'directory'
  const copyAction = (id: string, label: string, text: string): ActionSheetAction => ({
    id,
    group: 'copy',
    label,
    icon: Copy,
    onPress: () => {
      onClose()
      void clipboard.writeText(text).then(triggerSuccess, triggerError)
    }
  })
  const writes: ActionSheetAction[] = !canMutate
    ? []
    : [
        ...(isDirectory
          ? [
              {
                id: 'newFile',
                group: 'new',
                label: t('files.fileExplorerRowActions.newFile', 'New File'),
                icon: FilePlus2,
                onPress: () => onOpen({ kind: 'create', parent: node.relativePath, type: 'file' })
              },
              {
                id: 'newFolder',
                group: 'new',
                label: t('files.fileExplorerRowActions.newFolder', 'New Folder'),
                icon: FolderPlus,
                onPress: () => onOpen({ kind: 'create', parent: node.relativePath, type: 'folder' })
              }
            ]
          : []),
        {
          id: 'rename',
          group: 'change',
          label: t('files.fileExplorerRowActions.rename', 'Rename'),
          icon: Edit3,
          onPress: () => onOpen({ kind: 'rename', node })
        },
        // Desktop duplicates files only.
        ...(isDirectory
          ? []
          : [
              {
                id: 'duplicate',
                group: 'change',
                label: t('files.fileExplorerRowActions.duplicate', 'Duplicate'),
                icon: CopyPlus,
                disabled: blockedOffline,
                onPress: () => onDuplicate(node)
              }
            ])
      ]
  const actions: ActionSheetAction[] = [
    ...(share
      ? [
          {
            id: 'share',
            group: 'share',
            label: t('files.fileExplorerRowActions.share', 'Share'),
            icon: Share,
            loading: share.loading,
            onPress: share.onPress
          }
        ]
      : []),
    ...writes,
    copyAction('copyName', t('files.fileExplorerRowActions.copyName', 'Copy Name'), node.name),
    copyAction(
      'copyRelativePath',
      t('files.fileExplorerRowActions.copyRelativePath', 'Copy Relative Path'),
      node.relativePath
    ),
    ...(canMutate
      ? [
          {
            id: 'delete',
            group: 'delete',
            label: t('common.delete', 'Delete'),
            icon: Trash2,
            destructive: true,
            onPress: () => onOpen({ kind: 'delete', node })
          }
        ]
      : [])
  ]
  return <ActionSheetContent title={node.name} actions={actions} />
}

export type NameSheetView = Extract<SheetView, { kind: 'create' } | { kind: 'rename' }>
