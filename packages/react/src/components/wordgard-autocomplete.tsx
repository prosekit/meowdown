import { Popover } from '@base-ui/react/popover'
import {
  openWikilink,
  trackTrigger,
  replaceText,
  type TriggerMatch as Match,
  type TriggerKind as Kind,
  Leaf,
  GardSelection,
  getVirtualElementFromRange,
} from '@meowdown/core/wordgard'
import { use, useMemo, useState, useEffect, useLayoutEffect, useRef } from 'react'

import { useEditor, useExtension } from '../hooks/wordgard.ts'

import styles from './autocomplete-menu.module.css'
import { CollisionBoundaryContext } from './collision-boundary.ts'

export { insertTrigger, replaceText } from '@meowdown/core/wordgard'

export interface MenuRow {
  id?: string | undefined
  label: string
  detail?: string | undefined
  kbd?: string | undefined
  text?: string | (() => string) | undefined
  onSelect?: VoidFunction | undefined
}

export function useAutocomplete<Item>(
  kind: Kind,
  search?: (query: string) => Item[] | Promise<Item[]>,
) {
  const [match, setMatch] = useState<Match>()
  const [response, setResponse] = useState<{ match: Match; items: Item[] }>()
  const extension = useMemo(() => {
    return trackTrigger(kind, setMatch)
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
    if (!match || editor.state.readOnly) return
    const text = typeof row.text === 'function' ? row.text() : row.text
    replaceText(editor, match.from, match.to, text ?? '')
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
        editor.state.readOnly ||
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
