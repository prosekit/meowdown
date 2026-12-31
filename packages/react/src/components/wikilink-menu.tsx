import { returnTrue, supportsRegexLookbehind } from '@ocavue/utils'
import { useCallback, useEffect, useState, type ReactElement } from 'react'

import { useEditor } from '../hooks/use-editor.tsx'

import styles from './autocomplete-menu.module.css'
import {
  AutocompleteEmpty,
  AutocompleteItem,
  AutocompletePopup,
  useAutocompleteState,
} from './autocomplete-popup.tsx'
import { AutocompleteStore } from './autocomplete-store.ts'
import type { WikilinkItem, WikilinkSearchHandler } from './types.ts'

// Open the wikilink menu on either "[[" or "@", and close on "[" or "]".
//
// - "[[" matches "[[", "[[query", "[[multi word query". A space right after
//   "[[" is fine, so "[[ note" keeps the menu open.
// - "@" matches "@", "@query", "@multi word query", but NOT "@ ": a space
//   right after "@" cancels it, so prose like "meet @ 5pm" never opens the
//   menu. The lookbehind also keeps "@" inside a word (e.g. emails) from
//   triggering; the fallback drops only that boundary guard.
const regex = new RegExp(
  String.raw`(?:\[\[[^[\]]*|` +
    (supportsRegexLookbehind() ? String.raw`(?<!\S)` : '') +
    String.raw`@(?:[^[\]\s][^[\]]*)?)$`,
  'u',
)

function buildQuery(match: RegExpExecArray): string {
  return match[0].replace(/^(?:\[\[|@)/, '').trim()
}

function createStore(): AutocompleteStore {
  return new AutocompleteStore({ regex, filter: returnTrue, buildQuery, followCursor: true })
}

interface WikilinkMenuProps {
  onWikilinkSearch: WikilinkSearchHandler
}

// Deliberately not shared with TagMenu: the two menus are expected to
// diverge, so the duplication is kept until the differences are clear.

export function WikilinkMenu({ onWikilinkSearch }: WikilinkMenuProps): ReactElement {
  const editor = useEditor()
  const [store] = useState(createStore)
  const { open, query } = useAutocompleteState(store)
  const [items, setItems] = useState<WikilinkItem[]>([])
  const [loading, setLoading] = useState(false)

  // Searches notes (sync or async) and applies the result, unless aborted in
  // the meantime.
  const fetchItems = useCallback(
    async (query: string, signal: AbortSignal): Promise<void> => {
      if (signal.aborted) return
      setLoading(true)
      const result = await onWikilinkSearch(query)
      if (signal.aborted) return
      setItems(result)
      setLoading(false)
    },
    [onWikilinkSearch],
  )

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    // Defer so the effect body doesn't call setState synchronously.
    queueMicrotask(() => {
      void fetchItems(query, controller.signal)
    })
    return () => {
      controller.abort()
    }
  }, [open, query, fetchItems])

  return (
    <AutocompletePopup store={store} testId="wikilink-menu">
      {items.map((item) => (
        <AutocompleteItem
          key={item.target}
          value={item.target}
          onSelect={() => {
            editor.commands.insertText({ text: `[[${item.target}]]` })
            item.onSelect?.()
          }}
        >
          <span className={styles.Label}>{item.label ?? item.target}</span>
          {item.detail ? (
            <span className={styles.Detail} title={item.detail}>
              {item.detail}
            </span>
          ) : null}
        </AutocompleteItem>
      ))}
      <AutocompleteEmpty>{loading ? 'Loading...' : 'No notes found'}</AutocompleteEmpty>
    </AutocompletePopup>
  )
}
