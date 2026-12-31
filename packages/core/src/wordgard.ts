import { defineCommandOptions, insertMarkdown } from './wordgard/commands.ts'
export * from './wordgard/commands.ts'
export { EDITOR_KEY_BINDINGS } from './extensions/key-bindings.ts'
import type { Plot } from 'wordgard/doc'

import { definePaste, type PasteOptions } from './wordgard/paste.ts'
import { defineSubstitution, type SubstitutionOptions } from './wordgard/substitution.ts'
export * from './wordgard/paste.ts'
export * from './wordgard/substitution.ts'
import { defineInteractions, type InteractionOptions } from './wordgard/interactions.ts'
export * from './wordgard/interactions.ts'
import { defineCrossEditorDrag } from './wordgard/drag.ts'
export * from './wordgard/drag.ts'
import type { VirtualElement } from '@floating-ui/dom'
import { Command } from 'wordgard/command'
import { Wordgard, Decoration, Widget, KeyBinding } from 'wordgard/editor'
import { history } from 'wordgard/history'
import { GardSelection, GardState } from 'wordgard/state'
import { CellSelection } from 'wordgard/table'

import { defineBlocks } from './wordgard/blocks.ts'
import { measureRangeEdge } from './wordgard/caret-rect.ts'
import { defineClipboard, getSelectedText } from './wordgard/clipboard.ts'
import { codeEditing } from './wordgard/code.ts'
import {
  markdownToDoc,
  docToMarkdown,
  paragraphMarkdownToDoc,
  docToParagraphMarkdown,
} from './wordgard/converters.ts'
import { defineFilePaste, type FilePasteOptions } from './wordgard/files.ts'
import {
  defineFind,
  findNext,
  findPrevious,
  setSearchQuery,
  type SearchStatusHandler,
} from './wordgard/find.ts'
import { formattingKeys } from './wordgard/formatting.ts'
import { defineInline } from './wordgard/inline.ts'
import { defineWikilinkTrigger } from './wordgard/links-trigger.ts'
import { listEditing } from './wordgard/list.ts'
import {
  pendingEditing,
  startPendingReplacement,
  appendPendingReplacementText,
  acceptPendingReplacement,
  discardPendingReplacement,
  type AcceptPendingReplacementOptions,
  type StartPendingReplacementOptions,
} from './wordgard/pending.ts'
import { schema } from './wordgard/schema.ts'
import { tableEditing } from './wordgard/table.ts'

export * from './wordgard/blocks.ts'
export * from './wordgard/clipboard.ts'
export * from './wordgard/pending.ts'
export * from './wordgard/find.ts'
export * from './wordgard/selection-affordance.ts'
export { Command, KeyBinding, type VirtualElement }
export * from './wordgard/converters.ts'
export * from './wordgard/formatting.ts'
export * from './wordgard/inline.ts'
export * from './wordgard/list.ts'
export * from './wordgard/table.ts'
export { Wordgard, GardSelection, GardState }

type SelectionTarget = 'start' | 'end' | { type?: string; anchor: number; head?: number }
export type SelectionHint = SelectionTarget | ((doc: Plot.Doc) => SelectionTarget)

export interface EditorOptions
  extends InteractionOptions, FilePasteOptions, PasteOptions, SubstitutionOptions {
  wikilinkEnabled?: boolean | undefined
  bulletAfterHeading?: boolean | undefined
  backspaceDeletesEmptyFirstBlock?: boolean | undefined
  editorClassName?: string | undefined
  caretGlide?: boolean | undefined
  searchQuery?: string | undefined
  onSearchChange?: SearchStatusHandler | undefined
  onExitBoundary?:
    | ((options: { direction: 'up' | 'down'; event: KeyboardEvent }) => boolean | void)
    | undefined
  spellCheck?: boolean | undefined
  writingSuggestions?: boolean | undefined
  autoCorrect?: boolean | undefined
  autoCapitalize?: 'off' | 'sentences' | 'words' | 'characters' | undefined
  enterKeyHint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send' | undefined
  dir?: 'ltr' | 'rtl' | 'auto' | undefined
  lang?: string | undefined
  initialMarkdown?: string | undefined
  initialSelection?: SelectionHint | undefined
  frontmatter?: boolean | undefined
  singleParagraph?: boolean | undefined
  readOnly?: boolean | undefined
  placeholder?: string | ((state: GardState) => string) | undefined
  ariaLabel?: string | undefined
  onDocChange?: VoidFunction | undefined
  extensions?: GardState.Extension | undefined
}

function resolveSelection(hint: SelectionHint) {
  return (context: GardSelection.Context) => {
    const { doc } = context
    const target = typeof hint === 'function' ? hint(doc) : hint
    function edge(end: boolean) {
      const selection = end ? GardSelection.atEnd(context) : GardSelection.atStart(context)
      if (doc.resolve(selection.head).textblockParent) return selection.head
      let position: number | undefined
      doc.iterate((node, pos) => {
        if (position != null && !end) return false
        if (node.isPlot && node.isTextblock) {
          position = pos + 1 + (end ? node.contentLength : 0)
          return false
        }
      })
      return position ?? selection.head
    }
    if (target === 'start' || target === 'end') return GardSelection.cursor(edge(target === 'end'))
    if (target.type === 'cell') {
      const cells = CellSelection.create(doc, target.anchor, target.head)
      if (cells) return cells
    }
    if (target.type === 'node' && target.anchor >= 0 && target.anchor < doc.length) {
      const node = doc.nodeAt(target.anchor)
      if (node) return GardSelection.node(target.anchor, node)
    }
    function clamp(position: number) {
      if (position < 0) return edge(false)
      if (position > doc.length) return edge(true)
      return position
    }
    return GardSelection.range(clamp(target.anchor), clamp(target.head ?? target.anchor))
  }
}

const hintWidget = Widget.define<string>({
  render(text) {
    const element = document.createElement('wg-placeholder')
    element.textContent = text
    return element
  },
})

function placeholder(content: NonNullable<EditorOptions['placeholder']>) {
  return Decoration.Point.source.of((state) => {
    const { doc } = state
    if (doc.length > 0 && !(doc.length === 2 && doc.firstChild?.isPlot))
      return Decoration.Point.none
    const text = typeof content === 'function' ? content(state) : content
    if (!text) return Decoration.Point.none
    return Decoration.Point.set([
      [Decoration.Point.widget(hintWidget.of(text), { side: 1 }), doc.length > 0 ? 1 : 0],
    ])
  })
}

export function mountEditor(parent: HTMLElement, options: EditorOptions = {}) {
  const parse = (markdown: string) => {
    return options.singleParagraph
      ? paragraphMarkdownToDoc(markdown)
      : markdownToDoc(markdown, { frontmatter: currentOptions.frontmatter })
  }
  let currentOptions = { ...options }
  const behavior = { ...options }
  let rendering = { ...options }
  let inline = defineInline(rendering)
  let settingState = false
  const installed = new Set<GardState.Extension>()
  const extensions = GardState.Compartment.define('host')
  const appearance = GardState.Compartment.define('appearance')
  function viewOptions(config: EditorOptions) {
    return [
      GardState.readOnly.of(!!config.readOnly),
      Wordgard.editable.of(!config.readOnly),
      config.placeholder ? placeholder(config.placeholder) : [],
      Wordgard.theme({
        'wg-cursor': { borderLeftColor: 'var(--meowdown-caret)' },
      }),
      Wordgard.editorAttributes.of({ class: 'meowdown-editor' }),
      Wordgard.contentAttributes.of({
        class: ['meowdown-content', config.editorClassName].filter(Boolean).join(' '),
        'data-mark-mode': config.markMode ?? 'focus',
        'data-caret-glide': String(config.caretGlide !== false),
        spellcheck: config.spellCheck == null ? null : String(config.spellCheck),
        writingsuggestions:
          config.writingSuggestions == null ? null : String(config.writingSuggestions),
        autocorrect: config.autoCorrect == null ? null : config.autoCorrect ? 'on' : 'off',
        autocapitalize: config.autoCapitalize ?? null,
        enterkeyhint: config.enterKeyHint ?? null,
        dir: config.dir ?? null,
        lang: config.lang ?? null,
        'aria-label': config.ariaLabel ?? null,
      }),
      inline,
      defineInteractions(behavior),
      defineFilePaste(behavior),
      definePaste(behavior),
      defineSubstitution(behavior),
      defineClipboard(behavior),
    ]
  }
  const editor = Wordgard.create({
    parent,
    doc: parse(options.initialMarkdown ?? ''),
    selection: resolveSelection(options.initialSelection ?? 'start'),
    config: [
      schema,
      extensions.of([]),
      options.extensions ?? [],
      pendingEditing,
      history(),
      appearance.of(viewOptions(options)),
      defineFind({ onSearchChange: (status) => currentOptions.onSearchChange?.(status) }),
      options.singleParagraph ? [] : [defineCrossEditorDrag(), tableEditing, codeEditing],
      defineCommandOptions(behavior),
      defineWikilinkTrigger(() => !!behavior.wikilinkEnabled),
      defineBlocks(behavior),
      options.singleParagraph ? [] : listEditing,
      formattingKeys,

      Wordgard.transactionListener.of((transactions) => {
        if (settingState || !transactions.some((transaction) => transaction.docChanged)) return
        try {
          currentOptions.onDocChange?.()
        } catch (error) {
          reportError(error)
        }
      }),
    ],
  })
  if (options.searchQuery) Command.dispatch(editor, setSearchQuery, options.searchQuery)
  function getMarkdown() {
    return options.singleParagraph
      ? docToParagraphMarkdown(editor.state.doc)
      : docToMarkdown(editor.state.doc, { frontmatter: currentOptions.frontmatter })
  }
  function getSelection() {
    const { selection } = editor.state
    if (selection instanceof CellSelection)
      return { type: 'cell' as const, anchor: selection.anchorCell, head: selection.headCell }
    const { anchor, head } = selection
    if (editor.state.selection instanceof GardSelection.Node)
      return {
        type: 'node' as const,
        anchor: editor.state.selection.from,
        head: editor.state.selection.to,
      }
    return { type: 'text' as const, anchor, head }
  }
  function setState(markdown?: string, selection?: SelectionHint) {
    let doc = markdown == null ? undefined : parse(markdown)
    if (
      doc &&
      (options.singleParagraph
        ? docToParagraphMarkdown(doc)
        : docToMarkdown(doc, { frontmatter: currentOptions.frontmatter })) === getMarkdown()
    )
      doc = undefined
    if (!doc && !selection) return
    settingState = true
    try {
      editor.dispatch({
        ...(doc && {
          annotations: history.isolate.of(true),
          changes: { from: 0, to: editor.state.doc.length, insert: doc.slice(0) },
        }),
        ...(selection && { selection: resolveSelection(selection), scrollIntoView: true }),
      })
    } finally {
      settingState = false
    }
  }
  function updateOptions(config: EditorOptions, force = false) {
    const changed = new Set<keyof EditorOptions>()
    for (const key of Object.keys({ ...currentOptions, ...config }) as (keyof EditorOptions)[]) {
      if (!Object.is(currentOptions[key], config[key])) changed.add(key)
    }
    if (!force && changed.size === 0) return
    currentOptions = { ...config }
    for (const key of changed) {
      Object.assign(behavior, { [key]: config[key] })
      Object.assign(rendering, { [key]: config[key] })
    }
    if (changed.has('searchQuery'))
      Command.dispatch(editor, setSearchQuery, config.searchQuery ?? '')
    const reparse =
      force ||
      (
        [
          'markMode',
          'resolveFileLink',
          'resolveWikiEmbed',
          'resolveWikilink',
          'referenceDefinitions',
          'mediaUrlProtocols',
          'readOnly',
        ] as const
      ).some((key) => changed.has(key))
    if (reparse) {
      rendering = { ...config }
      inline = defineInline(rendering)
    }
    if (
      reparse ||
      (
        [
          'editorClassName',
          'placeholder',
          'caretGlide',
          'spellCheck',
          'writingSuggestions',
          'autoCorrect',
          'autoCapitalize',
          'enterKeyHint',
          'dir',
          'lang',
          'ariaLabel',
          'onLinkHover',
          'onWikilinkHover',
          'canLeaveLink',
        ] as const
      ).some((key) => changed.has(key))
    ) {
      editor.dispatch({ effects: appearance.reconfigure(viewOptions(currentOptions)) })
    }
  }
  return {
    getOptions: () => currentOptions as Readonly<EditorOptions>,
    patchConfig: (patch: EditorOptions) => updateOptions({ ...currentOptions, ...patch }),
    resetConfig: () => updateOptions(options),
    getEditor: () => editor,
    install(extension: GardState.Extension) {
      const entry = [extension]
      installed.add(entry)
      editor.dispatch({ effects: extensions.reconfigure([...installed]) })
      return () => {
        installed.delete(entry)
        editor.dispatch({ effects: extensions.reconfigure([...installed]) })
      }
    },
    startPendingReplacement: (input: StartPendingReplacementOptions) => {
      return Command.dispatch(editor, startPendingReplacement, input)
    },
    appendPendingReplacementText: (text: string) => {
      return Command.dispatch(editor, appendPendingReplacementText, text)
    },
    acceptPendingReplacement: (input?: AcceptPendingReplacementOptions) => {
      return Command.dispatch(editor, acceptPendingReplacement, input ?? null)
    },
    discardPendingReplacement: () => Command.dispatch(editor, discardPendingReplacement),
    setSearchQuery: (query: string) => Command.dispatch(editor, setSearchQuery, query),
    findNext: () => Command.dispatch(editor, findNext),
    findPrevious: () => Command.dispatch(editor, findPrevious),
    refreshMarkdownRendering: () => updateOptions(currentOptions, true),
    updateOptions,
    getMarkdown,
    getSelection,
    setState,
    getState: (): [string, ReturnType<typeof getSelection>] => [getMarkdown(), getSelection()],
    setMarkdown: (markdown: string) => setState(markdown),
    setSelection: (selection: SelectionHint) => setState(undefined, selection),
    insertMarkdown: (markdown: string) => Command.dispatch(editor, insertMarkdown, markdown),
    getSelectedText: () => getSelectedText(editor.state),
    focus: () => editor.focus(),
    scrollIntoView: () => editor.dispatch({ scrollIntoView: true }),
    isAtTextblockBoundary(direction: 'up' | 'down' | 'left' | 'right' | 'forward' | 'backward') {
      if (!editor.dom.isConnected) return false
      const { head } = editor.state.selection
      const block = editor.state.doc.resolve(head).textblockParent
      if (!block) return false
      if (direction === 'up' || direction === 'down') {
        const next = editor.moveVertically(editor.state.selection, direction === 'down')
        return !next || next.head === head || next.head < block.start || next.head > block.end
      }
      return head === (['left', 'backward'].includes(direction) ? block.start : block.end)
    },
    destroy: () => editor.dom.remove(),
  }
}

export type EditorHandle = ReturnType<typeof mountEditor>
export * from './wordgard/code.ts'

export function getVirtualElementFromRange(
  editor: Wordgard,
  { from, to }: { from: number; to: number },
): VirtualElement {
  let rect = new DOMRect()
  function getBoundingClientRect() {
    if (!editor.dom.isConnected || from < 0 || from > to || to > editor.state.doc.length)
      return rect
    const end = measureRangeEdge(editor, to, -1)
    const start = from === to ? end : measureRangeEdge(editor, from, 1)
    if (!start.height || !end.height) return rect
    const left = Math.min(start.left, end.left)
    const top = Math.min(start.top, end.top)
    rect = new DOMRect(
      left,
      top,
      Math.max(start.right, end.right) - left,
      Math.max(start.bottom, end.bottom) - top,
    )
    return rect
  }
  return {
    contextElement: editor.dom,
    getBoundingClientRect,
    getClientRects: () => [getBoundingClientRect()],
  }
}
export { Leaf } from 'wordgard/doc'
export { Paragraph, Heading, CodeBlock, ListItem } from './wordgard/schema.ts'
export { setTextblockType, unwrapBlock } from 'wordgard/command'
export type { Transaction } from 'wordgard/state'
export * from './wordgard/files.ts'
export * from './wordgard/links.ts'
export * from './wordgard/table-ui.ts'
export {
  getMarkBuilders,
  type TypedMarkBuilders,
  type InlineMarkContext,
  type InlineMarkOptions,
  type MarkChunk,
  type MdLinkTextAttrs,
  type MdImageAttrs,
  type MdFileAttrs,
  type MdWikilinkAttrs,
  type MdMathAttrs,
  type MdPackAttrs,
  parseInlineRuns,
  parseReferenceDefinition,
  MARK_NAMES,
  type ReferenceDefinition,
  type ReferenceDefinitions,
} from './wordgard/inline-parser.ts'
export { type Node as GardNode, type Plot, Slice } from 'wordgard/doc'
export {
  type ListItemAttrs,
  CodeBlockLanguage,
  Blockquote,
  Table,
  TableRow,
  BlockCell,
  BlockHeaderCell,
  CellAlign,
  Frontmatter,
  HTMLComment,
  HorizontalRule,
  LineBreak,
  HeadingSyntax,
  RuleMarker,
  Fence,
  documentSchema,
} from './wordgard/schema.ts'
export {
  references,
  collectReferenceDefinitions,
  isReferenceDefinitionNode,
} from './wordgard/references.ts'
export * from './wordgard/code-view.ts'
export { defaultResolveImageUrl } from './wordgard/media.ts'
export {
  defaultResolveXPost,
  defaultResolveYouTubeVideo,
  parsePostEmbedSnapshot,
} from './extensions/post-embed.ts'
export { formatFileSize } from './utils/format-file-size.ts'
export { getFileKind } from './utils/file-icon.ts'
export { getTextblockDisplayText } from './wordgard/inline-runs.ts'
export * from './wordgard/embed.ts'
export type XPostMediaClickHandler = NonNullable<EditorOptions['onXPostMediaClick']>
export type YouTubeVideoClickHandler = NonNullable<EditorOptions['onYouTubeVideoClick']>
export * from './wordgard/links-trigger.ts'
