import { Command } from 'wordgard/command'

import {
  defineFind,
  findNext,
  findPrevious,
  setSearchQuery,
  type SearchStatusHandler,
} from './wordgard/find.ts'
export * from './wordgard/find.ts'
import { Wordgard, placeholder } from 'wordgard/editor'
import { history } from 'wordgard/history'
import { GardSelection, GardState } from 'wordgard/state'

import { codeEditing } from './wordgard/code.ts'
import {
  markdownToDoc,
  docToMarkdown,
  paragraphMarkdownToDoc,
  docToParagraphMarkdown,
} from './wordgard/converters.ts'
import { formattingKeys } from './wordgard/formatting.ts'
import { defineInline, type InlineOptions } from './wordgard/inline.ts'
import { listEditing } from './wordgard/list.ts'
import { schema } from './wordgard/schema.ts'
import { tableEditing } from './wordgard/table.ts'

export * from './wordgard/converters.ts'
export * from './wordgard/formatting.ts'
export * from './wordgard/inline.ts'
export * from './wordgard/list.ts'
export * from './wordgard/table.ts'
export { Wordgard, GardSelection, GardState }

export type SelectionHint = 'start' | 'end' | { anchor: number; head?: number }

export interface EditorOptions extends InlineOptions {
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
  const appearance = GardState.Compartment.define('appearance')
  function viewOptions(config: EditorOptions) {
    return [
      GardState.readOnly.of(!!config.readOnly),
      Wordgard.editable.of(!config.readOnly),
      config.placeholder ? placeholder(config.placeholder) : [],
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
      defineInline(config),
    ]
  }
  const editor = Wordgard.create({
    parent,
    doc: parse(options.initialMarkdown ?? ''),
    selection: resolveSelection(options.initialSelection ?? 'start'),
    config: [
      schema,
      options.extensions ?? [],
      history(),
      appearance.of(viewOptions(options)),
      defineFind(options),
      Wordgard.domEventHandler('keydown', (event, view) => {
        if (
          event.isComposing ||
          view.compositionStarted ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        )
          return false
        const { selection } = view.state
        if (event.key === 'Escape' && !selection.empty) {
          view.dispatch({ selection: GardSelection.cursor(selection.head) })
          return true
        }
        if (
          !options.onExitBoundary ||
          !selection.empty ||
          (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')
        )
          return false
        const down = event.key === 'ArrowDown'
        if (view.moveVertically(selection, down)) return false
        return options.onExitBoundary({ direction: down ? 'down' : 'up', event }) !== false
      }),
      options.singleParagraph ? [] : [tableEditing, codeEditing, listEditing],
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
