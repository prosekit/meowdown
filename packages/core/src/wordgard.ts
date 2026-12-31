import { defineInteractions, type InteractionOptions } from './wordgard/interactions.ts'
export * from './wordgard/interactions.ts'
import { defineCrossEditorDrag } from './wordgard/drag.ts'
export * from './wordgard/drag.ts'
import type { VirtualElement } from '@floating-ui/dom'
import { Command } from 'wordgard/command'
import { Wordgard, placeholder, KeyBinding } from 'wordgard/editor'
import { history } from 'wordgard/history'
import { GardSelection, GardState } from 'wordgard/state'

import { defineBlocks } from './wordgard/blocks.ts'
import { defineClipboard } from './wordgard/clipboard.ts'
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

export type SelectionHint = 'start' | 'end' | { anchor: number; head?: number }

export interface EditorOptions extends InteractionOptions, FilePasteOptions {
  bulletAfterHeading?: boolean | undefined
  backspaceDeletesEmptyFirstBlock?: boolean | undefined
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
  placeholder?: string | undefined
  ariaLabel?: string | undefined
  onDocChange?: VoidFunction | undefined
  extensions?: GardState.Extension | undefined
}

function resolveSelection(hint: SelectionHint) {
  if (hint === 'start') return (context: GardSelection.Context) => GardSelection.atStart(context)
  if (hint === 'end') return (context: GardSelection.Context) => GardSelection.atEnd(context)
  return GardSelection.range(hint.anchor, hint.head)
}

export function mountEditor(parent: HTMLElement, options: EditorOptions = {}) {
  const parse = (markdown: string) => {
    return options.singleParagraph
      ? paragraphMarkdownToDoc(markdown)
      : markdownToDoc(markdown, { frontmatter: options.frontmatter })
  }
  const installed = new Set<GardState.Extension>()
  const extensions = GardState.Compartment.define('host')
  const appearance = GardState.Compartment.define('appearance')
  function viewOptions(config: EditorOptions) {
    return [
      GardState.readOnly.of(!!config.readOnly),
      Wordgard.editable.of(!config.readOnly),
      config.placeholder ? placeholder(config.placeholder) : [],
      Wordgard.theme({
        'wg-content': {
          boxSizing: 'border-box',
          outline: 'none',
          fontSize: '1.0625rem',
          lineHeight: '1.7',
          color: 'var(--meowdown-text)',
          padding: '1.25rem var(--meowdown-gutter, 3.5rem) 1.75rem',
          tabSize: '4',
        },
        'wg-content :is(p,h1,h2,h3,h4,h5,h6,blockquote,pre,hr)': { margin: '0' },
        'wg-content p': { paddingBlock: 'var(--meowdown-block-padding)', whiteSpace: 'pre-wrap' },
        'wg-cursor': { borderLeftColor: 'var(--meowdown-caret)' },
      }),
      Wordgard.contentAttributes.of({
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
      config.caretGlide === false
        ? []
        : Wordgard.theme({
            '@media (prefers-reduced-motion: no-preference)': {
              'wg-cursor': { transition: 'top 70ms ease-out, left 70ms ease-out' },
            },
          }),
      defineInline(config),
      defineInteractions(config),
      defineFilePaste(config),
      defineClipboard(config),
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
      defineFind(options),
      options.singleParagraph ? [] : [defineCrossEditorDrag(), tableEditing, codeEditing],
      defineBlocks(options),
      options.singleParagraph ? [] : listEditing,
      formattingKeys,

      Wordgard.transactionListener.of((transactions) => {
        if (transactions.some((transaction) => transaction.docChanged)) options.onDocChange?.()
      }),
    ],
  })
  if (options.searchQuery) Command.dispatch(editor, setSearchQuery, options.searchQuery)
  function getMarkdown() {
    return options.singleParagraph
      ? docToParagraphMarkdown(editor.state.doc)
      : docToMarkdown(editor.state.doc, { frontmatter: options.frontmatter })
  }
  function getSelection() {
    const { anchor, head } = editor.state.selection
    return { anchor, head }
  }
  function setState(markdown?: string, selection?: SelectionHint) {
    const doc = markdown == null ? undefined : parse(markdown)
    editor.dispatch({
      ...(doc && { changes: { from: 0, to: editor.state.doc.length, insert: doc.slice(0) } }),
      ...(selection && { selection: resolveSelection(selection) }),
    })
  }
  return {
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
    updateOptions(config: EditorOptions) {
      editor.dispatch({ effects: appearance.reconfigure(viewOptions(config)) })
    },
    getMarkdown,
    getSelection,
    setState,
    getState: (): [string, ReturnType<typeof getSelection>] => [getMarkdown(), getSelection()],
    setMarkdown: (markdown: string) => setState(markdown, 'start'),
    setSelection: (selection: SelectionHint) => setState(undefined, selection),
    insertMarkdown(markdown: string) {
      const doc = parse(markdown)
      const block = doc.content[0]
      const content =
        doc.content.length === 1 && block?.isPlot && block.isTextblock
          ? doc.slice(1, block.length - 1)
          : doc.slice(0)
      editor.dispatch({
        changes: editor.state.selection.replaceWith(content),
        scrollIntoView: true,
      })
    },
    getSelectedText: () => editor.state.selection.toSlice(editor.state.doc).textContent(),
    focus: () => editor.focus(),
    scrollIntoView: () => editor.dispatch({ scrollIntoView: true }),
    isAtTextblockBoundary(direction: 'up' | 'down' | 'left' | 'right' | 'forward' | 'backward') {
      const { head } = editor.state.selection
      const block = editor.state.doc.resolve(head).textblockParent
      return head === (['up', 'left', 'backward'].includes(direction) ? block?.start : block?.end)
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
    if (!editor.dom.isConnected || to > editor.state.doc.length) return rect
    const start = editor.coordsAtPos(from, 1)
    const end = from === to ? start : editor.coordsAtPos(to, -1)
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
export type { FileSaveErrorHandler, FilePasteHandler } from './extensions/file-paste.ts'
