import {
  mountEditor,
  Heading,
  getTextblockDisplayText,
  type Plot,
  type LinkCopyHandler,
  type LinkPreviewResolver,
  type FilePasteOptions,
  type EditorOptions,
  type EditorHandle as CoreHandle,
} from '@meowdown/core/wordgard'
import { clsx } from 'clsx/lite'
import GithubSlugger from 'github-slugger'
import {
  useState,
  useCallback,
  useLayoutEffect,
  useRef,
  useImperativeHandle,
  type ComponentType,
  type Ref,
  type ReactNode,
} from 'react'

import { ROOT_CLASS } from '../class-names.ts'
import { EditorContext } from '../hooks/wordgard.ts'
import type { TimeFormat } from '../utils/date-format.ts'

import { BlockHandle } from './block-handle.tsx'
import { CodeBlockViews, type CodeBlockViewProps } from './code-block-view.tsx'
import { CollisionBoundaryContext, type CollisionBoundary } from './collision-boundary.ts'
import { DropIndicator } from './drop-indicator.tsx'
import { EmbedMenu } from './embed-menu.tsx'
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

function decodeHeadingFragment(fragment: string): string {
  const source = fragment.startsWith('#') ? fragment.slice(1) : fragment
  try {
    return decodeURIComponent(source)
  } catch {
    return source
  }
}

function headingLookupKey(value: string): string {
  return value.normalize('NFKC').trim().replaceAll(/\s+/g, ' ').toLowerCase()
}

function findHeadingPosition(doc: Plot.Doc, fragment: string): number | undefined {
  const decodedTarget = decodeHeadingFragment(fragment)
  const target = headingLookupKey(decodedTarget)
  if (!target) return
  const slugTarget = decodedTarget.normalize('NFKC').toLowerCase()
  const slugger = new GithubSlugger()
  let match: number | undefined
  doc.iterate((node, pos) => {
    if (match != null) return false
    if (!node.isPlot || node.type !== Heading) return true
    const displayText = getTextblockDisplayText(node, undefined, doc)
    const slug = slugger.slug(displayText)
    if (
      headingLookupKey(node.textContent()) === target ||
      headingLookupKey(displayText) === target ||
      slug === slugTarget
    ) {
      match = pos + 1
      return false
    }
    return true
  })
  return match
}

export type EditorHandle = CoreHandle & {
  openSelectionMenu: () => void
  revealHeading: (fragment: string) => boolean
}
export type EditorMode = 'focus' | 'show' | 'hide'
export interface EditorProps extends EditorOptions {
  onLinkCopy?: LinkCopyHandler | undefined
  resolveLinkPreview?: LinkPreviewResolver | undefined
  CodeBlockView?: ComponentType<CodeBlockViewProps> | false | undefined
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
  CodeBlockView,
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

  children,
  ...props
}: EditorProps) {
  const options = { linkPaste: true, embedPaste: true, substitution: true, ...props }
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
  const tagRef = useRef(options.onTagClick)
  const handleTagClick = useCallback<NonNullable<EditorOptions['onTagClick']>>(
    (payload) => tagRef.current?.(payload),
    [],
  )
  useLayoutEffect(() => {
    tagRef.current = options.onTagClick
  }, [options.onTagClick])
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
      onTagClick: handleTagClick,
      onSearchChange: (status) => searchRef.current?.(status),
      onExitBoundary: (payload) => (boundaryRef.current ? boundaryRef.current(payload) : false),
      onDocChange: () => onChangeRef.current?.(),
    })
    mountedRef.current = {
      ...mounted,
      openSelectionMenu,
      revealHeading(fragment) {
        const position = findHeadingPosition(mounted.getEditor().state.doc, fragment)
        if (position == null) return false
        mounted.setSelection({ anchor: position })
        return true
      },
    }
    setHandle(mountedRef.current)
    return () => {
      mounted.destroy()
      mountedRef.current = undefined
    }
  }, [openSelectionMenu, handleTagClick])
  const queryRef = useRef(options.searchQuery)
  useLayoutEffect(() => {
    if (queryRef.current === options.searchQuery) return
    queryRef.current = options.searchQuery
    mountedRef.current?.setSearchQuery(options.searchQuery ?? '')
  }, [options.searchQuery])
  useLayoutEffect(() => {
    const next = { ...options, markMode: mode, onTagClick: handleTagClick }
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
      'editorClassName',
      'embedPaste',
      'linkPaste',
      'substitution',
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
      <div ref={hostRef} />
      {handle && (
        <EditorContext value={handle}>
          <CollisionBoundaryContext value={collisionBoundary}>
            {children}
            <EmbedMenu readOnly={options.readOnly} />
            {!options.singleParagraph && <CodeBlockViews component={CodeBlockView} />}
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
