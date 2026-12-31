import { Popover } from '@base-ui/react/popover'
import {
  Wordgard,
  Leaf,
  CodeBlock,
  GardSelection,
  getVirtualElementFromRange,
  getInlineRuns,
  type GardState,
} from '@meowdown/core/wordgard'
import { use, useMemo, useState, useEffect, useLayoutEffect, useRef } from 'react'

import { useEditor, useExtension } from '../hooks/wordgard.ts'

import styles from './autocomplete-menu.module.css'
import { CollisionBoundaryContext } from './collision-boundary.ts'

const triggers = {
  tag: /(?<!\S)#[\da-z]+$/iu,
  slash: /(?<!\S)\/(?!\/)(\S.*)?$/u,
  wikilink: /(?:\[\[[^[\]]*|(?<!\S)@(?:[^[\]\s][^[\]]*)?)$/u,
}
type Kind = keyof typeof triggers
interface Match {
  from: number
  to: number
  query: string
}
export interface MenuRow {
  id?: string | undefined
  label: string
  detail?: string | undefined
  kbd?: string | undefined
  text?: string | undefined
  onSelect?: VoidFunction | undefined
}

function matchTrigger(state: GardState, kind: Kind): Match | undefined {
  const { selection } = state
  const block = state.sel.head.textblockParent
  if (!selection.empty || !block || block.type === CodeBlock.type || state.readOnly) return
  const before = block.node.textContent().slice(0, selection.head - block.start)
  const match = triggers[kind].exec(before)
  if (!match) return
  const query =
    kind === 'wikilink'
      ? match[0].replace(/^(?:\[\[|@)/, '').trim()
      : match[0]
          .slice(1)
          .toLowerCase()
          .replaceAll(/[^\p{L}\p{N} ]/gu, '')
  return { from: block.start + match.index, to: selection.head, query }
}

export function replaceText(editor: Wordgard, from: number, to: number, text: string) {
  editor.dispatch({
    changes: { from, to, insert: text ? [Leaf.text(text)] : [] },
    selection: GardSelection.cursor(from + text.length),
    scrollIntoView: true,
  })
}

export function insertTrigger(editor: Wordgard, trigger: string) {
  const { state } = editor
  const block = state.sel.from.textblockParent
  if (!block || block.type === CodeBlock.type || state.readOnly || state.selection.to > block.end)
    return false
  const { from, to } = state.selection
  const prefix = /\S$/u.test(block.node.textContent().slice(0, from - block.start)) ? ' ' : ''
  replaceText(editor, from, to, prefix + trigger)
  return true
}

function isWikilinkTrigger(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'k')
    return true
  return event.key === '[' && !event.ctrlKey && !event.metaKey && !event.altKey
}

function openWikilink(editor: Wordgard, event: KeyboardEvent) {
  if (!isWikilinkTrigger(event)) return false
  const { state } = editor
  const { selection } = state
  if (!(selection instanceof GardSelection.Text) || state.readOnly) return false
  if (event.key === '[' && selection.empty) return false
  const block = state.sel.from.textblockParent
  if (!block || block.type === CodeBlock.type || selection.to > block.end) return false
  let query = ''
  const text = block.node.textContent()
  let cursor = selection.from - block.start
  const end = selection.to - block.start
  for (const { mark, from, to } of getInlineRuns(block.node)) {
    if (from >= end || to <= cursor) continue
    if (mark.name === 'mdMark' || mark.name === 'mdLinkUri' || mark.name === 'mdLinkTitle') {
      query += text.slice(cursor, from)
      cursor = to
    }
  }
  query += text.slice(cursor, end)
  if (query.startsWith('[[')) return false
  replaceText(editor, selection.from, selection.to, '[[' + query.replace(/^\[/, ''))
  return true
}

export function useAutocomplete<Item>(
  kind: Kind,
  search?: (query: string) => Item[] | Promise<Item[]>,
) {
  const [match, setMatch] = useState<Match>()
  const [response, setResponse] = useState<{ match: Match; items: Item[] }>()
  const extension = useMemo(() => {
    return Wordgard.transactionListener.of((transactions, editor) => {
      const changed = transactions.some((transaction) => transaction.docChanged)
      if (!changed && transactions[0]?.startState.selection.eq(editor.state.selection)) return
      const next = matchTrigger(editor.state, kind)
      setMatch((previous) => (changed || previous?.from === next?.from ? next : undefined))
    })
  }, [kind])
  useExtension(extension)
  useEffect(() => {
    if (!match || !search) return
    let stale = false
    async function load(current: Match, fetchItems: (query: string) => Item[] | Promise<Item[]>) {
      const items = await fetchItems(current.query)
      if (!stale) setResponse({ match: current, items })
    }
    void load(match, search)
    return () => {
      stale = true
    }
  }, [match, search])
  return {
    kind,
    match,
    close: () => setMatch(undefined),
    items: response?.match === match ? (response?.items ?? []) : [],
    loading: !!search && response?.match !== match,
  }
}

export function AutocompleteMenu({
  kind,
  match,
  close,
  rows,
  empty,
}: {
  kind: Kind
  match: Match | undefined
  close: () => void
  rows: MenuRow[]
  empty: string
}) {
  const editor = useEditor()
  const boundary = use(CollisionBoundaryContext)
  const [active, setActive] = useState(0)
  const popupRef = useRef<HTMLDivElement>(null)
  const anchor = useMemo(
    () => match && getVirtualElementFromRange(editor, { from: match.from, to: match.from }),
    [editor, match],
  )
  function choose(row: MenuRow) {
    if (!match) return
    replaceText(editor, match.from, match.to, row.text ?? '')
    close()
    editor.focus()
    row.onSelect?.()
  }
  useLayoutEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.isComposing || editor.compositionStarted) return
      if (kind === 'wikilink' && openWikilink(editor, event)) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      if (!match) return
      if (event.key === 'Escape') close()
      else if ((event.key === 'Enter' || event.key === 'Tab') && active < rows.length)
        choose(rows[active])
      else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && rows.length > 0) {
        const index = (active + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
        setActive(index)
        popupRef.current?.children[index]?.scrollIntoView({ block: 'nearest' })
      } else return
      event.preventDefault()
      event.stopPropagation()
    }
    function onInput(event: InputEvent) {
      if (
        !match ||
        !event.cancelable ||
        event.inputType !== 'insertText' ||
        !event.data ||
        event.isComposing ||
        editor.compositionStarted
      )
        return
      const { selection } = editor.state
      if (!selection.empty || selection.head !== match.to) return
      event.preventDefault()
      event.stopPropagation()
      editor.dispatch({
        changes: { from: match.to, insert: [Leaf.text(event.data)] },
        selection: GardSelection.cursor(match.to + event.data.length),
        userEvent: 'input.type',
        scrollIntoView: true,
      })
      editor.flush()
      editor.focus()
    }
    editor.dom.addEventListener('beforeinput', onInput, { capture: true })
    editor.dom.addEventListener('keydown', onKey, { capture: true })
    return () => {
      editor.dom.removeEventListener('keydown', onKey, true)
      editor.dom.removeEventListener('beforeinput', onInput, true)
    }
  })
  useLayoutEffect(() => {
    if (match && editor.hasFocus && !editor.compositionStarted) editor.focus()
  }, [editor, match])
  return (
    <Popover.Root
      open={!!match}
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Popover.Portal container={editor.dom.parentElement}>
        <Popover.Positioner
          className={styles.Positioner}
          anchor={anchor}
          side="bottom"
          sideOffset={8}
          align="start"
          alignOffset={-4}
          collisionPadding={8}
          collisionBoundary={boundary}
          style={{ maxHeight: 'var(--available-height)' }}
        >
          <Popover.Popup
            ref={popupRef}
            className={styles.Popup}
            data-testid={kind + '-menu'}
            initialFocus={false}
            finalFocus={false}
            onMouseDown={(event) => event.preventDefault()}
            role="listbox"
          >
            {rows.map((row, index) => (
              <div
                role="option"
                aria-selected={index === active}
                key={row.id ?? row.label}
                data-highlighted={index === active ? '' : undefined}
                className={styles.Item}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(row)}
              >
                <span className={styles.Label}>{row.label}</span>
                {row.detail ? (
                  <span className={styles.Detail} title={row.detail}>
                    {row.detail}
                  </span>
                ) : null}
                {row.kbd ? <kbd>{row.kbd}</kbd> : null}
              </div>
            ))}
            {rows.length === 0 ? <div className={styles.Item}>{empty}</div> : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
