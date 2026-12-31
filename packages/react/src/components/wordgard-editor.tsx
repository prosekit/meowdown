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

function findHeadingPosition(
  doc: Plot.Doc,
  fragment: string,
  options: EditorOptions,
): number | undefined {
  const decodedTarget = decodeHeadingFragment(fragment)
  const target = headingLookupKey(decodedTarget)
  if (!target) return
  const slugTarget = decodedTarget.normalize('NFKC').toLowerCase()
  const slugger = new GithubSlugger()
  let match: number | undefined
  doc.iterate((node, pos) => {
    if (match != null) return false
    if (!node.isPlot || node.type !== Heading) return true
    const displayText = getTextblockDisplayText(node, options, doc)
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

function useSelectionMenu(
  mountedRef: { current: EditorHandle | undefined },
  selectionEnabled: boolean,
) {
  const [selection, setSelection] = useState<SelectionMenuContext>()
  if (!selectionEnabled && selection) setSelection(undefined)
  const selectionEnabledRef = useRef(selectionEnabled)
  useLayoutEffect(() => {
    selectionEnabledRef.current = selectionEnabled
  }, [selectionEnabled])
  const openSelectionMenu = useCallback(() => {
    const editor = mountedRef.current
    if (!editor || !selectionEnabledRef.current || editor.getEditor().state.readOnly) return
    const { from, to, empty } = editor.getEditor().state.selection
    if (!empty) setSelection({ from, to, selectedText: editor.getSelectedText() })
  }, [mountedRef])
  const closeSelectionMenu = useCallback(() => setSelection(undefined), [])
  return { selection, openSelectionMenu, closeSelectionMenu }
}

export function MarkdownEditor({
  CodeBlockView,
  blockHandle = true,
  onTagSearch,
  onWikilinkSearch,
  onSlashMenuSearch,
  timeFormat,
  mode = 'focus',
  linkPaste = true,
  embedPaste = true,
  substitution = true,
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
  const options = { ...props, linkPaste, embedPaste, substitution }
  const hostRef = useRef<HTMLDivElement>(null)
  const mountedRef = useRef<EditorHandle | undefined>(undefined)
  const [handle, setHandle] = useState<EditorHandle>()
  const { selection, openSelectionMenu, closeSelectionMenu } = useSelectionMenu(
    mountedRef,
    !!onSelectionMenuSearch && !options.readOnly,
  )
  const initialRef = useRef({ ...options, markMode: mode })
  const searchRef = useRef(options.onSearchChange)
  const boundaryRef = useRef(options.onExitBoundary)
  const onChangeRef = useRef(options.onDocChange)
  useLayoutEffect(() => {
    searchRef.current = options.onSearchChange
    boundaryRef.current = options.onExitBoundary
    onChangeRef.current = options.onDocChange
  }, [options.onDocChange, options.onSearchChange, options.onExitBoundary])
  const callbacksRef = useRef<
    Pick<EditorOptions, 'onSearchChange' | 'onExitBoundary' | 'onDocChange'>
  >({
    onSearchChange: (status) => searchRef.current?.(status),
    onExitBoundary: (payload) => (boundaryRef.current ? boundaryRef.current(payload) : false),
    onDocChange: () => onChangeRef.current?.(),
  })
  useLayoutEffect(() => {
    const parent = hostRef.current
    if (!parent) return
    const mounted = mountEditor(parent, { ...initialRef.current, ...callbacksRef.current })
    mountedRef.current = {
      ...mounted,
      openSelectionMenu,
      revealHeading(fragment) {
        const position = findHeadingPosition(
          mounted.getEditor().state.doc,
          fragment,
          mounted.getOptions(),
        )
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
  }, [openSelectionMenu])
  useLayoutEffect(() => {
    const next = { ...options, markMode: mode }
    const keys = [
      'searchQuery',
      'wikilinkEnabled',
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
      'bulletAfterHeading',
      'backspaceDeletesEmptyFirstBlock',
      'frontmatter',
      'onTagClick',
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
      mountedRef.current?.updateOptions({ ...next, ...callbacksRef.current })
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
            {!options.readOnly && (
              <>
                <SlashMenu
                  singleParagraph={options.singleParagraph}
                  timeFormat={timeFormat}
                  onSlashMenuSearch={onSlashMenuSearch}
                  onFilePaste={options.onFilePaste}
                  onFileSaveError={options.onFileSaveError}
                />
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
              </>
            )}
          </CollisionBoundaryContext>
        </EditorContext>
      )}
    </div>
  )
}
