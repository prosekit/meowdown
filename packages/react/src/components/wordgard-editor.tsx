import {
  type LinkCopyHandler,
  type LinkPreviewResolver,
  type FilePasteOptions,
  mountEditor,
  type EditorOptions,
  type EditorHandle as CoreHandle,
} from '@meowdown/core/wordgard'
import { clsx } from 'clsx/lite'
import {
  useState,
  useCallback,
  useLayoutEffect,
  useRef,
  useImperativeHandle,
  type Ref,
  type ReactNode,
} from 'react'

import { ROOT_CLASS } from '../class-names.ts'
import { EditorContext } from '../hooks/wordgard.ts'
import type { TimeFormat } from '../utils/date-format.ts'

import { BlockHandle } from './block-handle.tsx'
import { CollisionBoundaryContext, type CollisionBoundary } from './collision-boundary.ts'
import { DropIndicator } from './drop-indicator.tsx'
import { LinkMenu } from './link-menu.tsx'
import { PendingReplacementPreview } from './pending-replacement-preview.tsx'
import { SelectionMenu } from './selection-menu.tsx'
import { SlashMenu } from './slash-menu.tsx'
import { TableHandle } from './table-handle.tsx'
import { TagMenu } from './tag-menu.tsx'
import type {
  SlashMenuSearchHandler,
  TagSearchHandler,
  WikilinkSearchHandler,
  SelectionMenuContext,
  SelectionMenuSearchHandler,
  PendingReplacementResolveHandler,
} from './types.ts'
import { WikilinkMenu } from './wikilink-menu.tsx'

export type EditorHandle = CoreHandle & { openSelectionMenu: () => void }
export type EditorMode = 'focus' | 'show' | 'hide'
export interface EditorProps extends EditorOptions {
  onLinkCopy?: LinkCopyHandler | undefined
  resolveLinkPreview?: LinkPreviewResolver | undefined
  blockHandle?: boolean | undefined
  onTagSearch?: TagSearchHandler | undefined
  onWikilinkSearch?: WikilinkSearchHandler | undefined
  onSlashMenuSearch?: SlashMenuSearchHandler | undefined
  onFilePaste?: FilePasteOptions['onFilePaste'] | undefined
  onFileSaveError?: FilePasteOptions['onFileSaveError'] | undefined
  timeFormat?: TimeFormat | undefined
  onSelectionMenuSearch?: SelectionMenuSearchHandler | undefined
  selectionMenuAffordance?: boolean | undefined
  pendingReplacementActions?: ReactNode
  onPendingReplacementResolve?: PendingReplacementResolveHandler | undefined
  collisionBoundary?: CollisionBoundary | undefined
  mode?: EditorMode | undefined
  handleRef?: Ref<EditorHandle> | undefined
  wrapperClassName?: string | undefined
  editorClassName?: string | undefined
  children?: ReactNode | undefined
}

export function MarkdownEditor({
  blockHandle = true,
  onTagSearch,
  onWikilinkSearch,
  onSlashMenuSearch,
  timeFormat,
  mode = 'focus',
  handleRef,
  collisionBoundary,
  onSelectionMenuSearch,
  selectionMenuAffordance = true,
  pendingReplacementActions,
  onPendingReplacementResolve,
  wrapperClassName,
  editorClassName,
  children,
  ...options
}: EditorProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const initialRef = useRef({ ...options, markMode: mode })
  const mountedRef = useRef<EditorHandle | undefined>(undefined)
  const [handle, setHandle] = useState<EditorHandle>()
  const [selection, setSelection] = useState<SelectionMenuContext>()
  const openSelectionMenu = useCallback(() => {
    const editor = mountedRef.current
    if (!editor) return
    const { from, to, empty } = editor.getEditor().state.selection
    if (!empty) setSelection({ from, to, selectedText: editor.getSelectedText() })
  }, [])
  const closeSelectionMenu = useCallback(() => setSelection(undefined), [])
  const searchRef = useRef(options.onSearchChange)
  const boundaryRef = useRef(options.onExitBoundary)
  const onChangeRef = useRef(options.onDocChange)
  useLayoutEffect(() => {
    searchRef.current = options.onSearchChange
    boundaryRef.current = options.onExitBoundary
    onChangeRef.current = options.onDocChange
  }, [options.onDocChange, options.onSearchChange, options.onExitBoundary])
  useLayoutEffect(() => {
    const parent = hostRef.current
    if (!parent) return
    const mounted = mountEditor(parent, {
      ...initialRef.current,
      onSearchChange: (status) => searchRef.current?.(status),
      onExitBoundary: (payload) => (boundaryRef.current ? boundaryRef.current(payload) : false),
      onDocChange: () => onChangeRef.current?.(),
    })
    mountedRef.current = { ...mounted, openSelectionMenu }
    setHandle(mountedRef.current)
    return () => {
      mounted.destroy()
      mountedRef.current = undefined
    }
  }, [openSelectionMenu])
  const queryRef = useRef(options.searchQuery)
  useLayoutEffect(() => {
    if (queryRef.current === options.searchQuery) return
    queryRef.current = options.searchQuery
    mountedRef.current?.setSearchQuery(options.searchQuery ?? '')
  }, [options.searchQuery])
  useLayoutEffect(() => {
    const next = { ...options, markMode: mode }
    const keys = [
      'resolveFileInfo',
      'resolveImageUrl',
      'resolveXPost',
      'resolveYouTubeVideo',
      'onXPostMediaClick',
      'onYouTubeVideoClick',
      'mediaUrlProtocols',
      'caretGlide',
      'markMode',
      'onFilePaste',
      'onFileSaveError',
      'readOnly',
      'placeholder',
      'ariaLabel',
      'lang',
      'dir',
      'spellCheck',
      'writingSuggestions',
      'autoCorrect',
      'autoCapitalize',
      'enterKeyHint',
      'onLinkClick',
      'onWikilinkClick',
      'onImageClick',
      'onFileClick',
      'onTagClick',
      'onLinkHover',
      'onWikilinkHover',
      'canLeaveLink',
      'resolveWikilink',
      'resolveFileLink',
      'resolveWikiEmbed',
      'referenceDefinitions',
    ] as const
    if (keys.some((key) => next[key] !== initialRef.current[key])) {
      initialRef.current = next
      mountedRef.current?.updateOptions(next)
    }
  })
  useImperativeHandle(handleRef, () => {
    if (!mountedRef.current) throw new Error('Editor was not mounted')
    return mountedRef.current
  }, [])
  return (
    <div className={clsx(ROOT_CLASS, wrapperClassName)}>
      <div ref={hostRef} className={editorClassName} />
      {handle && (
        <EditorContext value={handle}>
          <CollisionBoundaryContext value={collisionBoundary}>
            {children}
            {!options.readOnly && !options.singleParagraph && <TableHandle />}
            <LinkMenu
              onLinkClick={options.onLinkClick}
              onLinkCopy={options.onLinkCopy}
              resolveLinkPreview={options.resolveLinkPreview}
              readOnly={options.readOnly}
            />
            {blockHandle && !options.readOnly && !options.singleParagraph && (
              <>
                <BlockHandle />
                <DropIndicator />
              </>
            )}
            {!options.singleParagraph && !options.readOnly && (
              <SlashMenu
                timeFormat={timeFormat}
                onSlashMenuSearch={onSlashMenuSearch}
                onFilePaste={options.onFilePaste}
                onFileSaveError={options.onFileSaveError}
              />
            )}
            {onTagSearch && <TagMenu onTagSearch={onTagSearch} />}
            {onWikilinkSearch && <WikilinkMenu onWikilinkSearch={onWikilinkSearch} />}
            {onSelectionMenuSearch && (
              <SelectionMenu
                onSelectionMenuSearch={onSelectionMenuSearch}
                context={selection}
                onOpen={openSelectionMenu}
                onClose={closeSelectionMenu}
                affordance={selectionMenuAffordance}
              />
            )}
            <PendingReplacementPreview
              actions={pendingReplacementActions}
              {...(onPendingReplacementResolve && { onResolve: onPendingReplacementResolve })}
            />
          </CollisionBoundaryContext>
        </EditorContext>
      )}
    </div>
  )
}
