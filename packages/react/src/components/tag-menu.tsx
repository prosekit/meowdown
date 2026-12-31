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
import type { TagItem, TagSearchHandler } from './types.ts'

// Match "#tag" with at least one character, so typing a heading ("# ") never
// opens the menu. Do not match "abc#def".
const regex = new RegExp(
  (supportsRegexLookbehind() ? String.raw`(?<!\S)` : '') + String.raw`#[\da-z]+$`,
  'iu',
)

function createStore(): AutocompleteStore {
  return new AutocompleteStore({ regex, filter: returnTrue })
}

interface TagMenuProps {
  onTagSearch: TagSearchHandler
}

// Deliberately not shared with WikilinkMenu: the two menus are expected to
// diverge, so the duplication is kept until the differences are clear.

export function TagMenu({ onTagSearch }: TagMenuProps): ReactElement {
  const editor = useEditor()
  const [store] = useState(createStore)
  const { open, query } = useAutocompleteState(store)
  const [items, setItems] = useState<TagItem[]>([])
  const [loading, setLoading] = useState(false)

  // Searches tags (sync or async) and applies the result, unless aborted in
  // the meantime.
  const fetchItems = useCallback(
    async (query: string, signal: AbortSignal): Promise<void> => {
      if (signal.aborted) return
      setLoading(true)
      const result = await onTagSearch(query)
      if (signal.aborted) return
      setItems(result)
      setLoading(false)
    },
    [onTagSearch],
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
    <AutocompletePopup store={store} testId="tag-menu">
      {items.map((item) => (
        <AutocompleteItem
          key={item.tag}
          value={item.tag}
          onSelect={() => {
            editor.commands.insertText({ text: `#${item.tag} ` })
            item.onSelect?.()
          }}
        >
          <span className={styles.Label}>{item.label ?? `#${item.tag}`}</span>
          {item.detail ? <span className={styles.Detail}>{item.detail}</span> : null}
        </AutocompleteItem>
      ))}
      <AutocompleteEmpty>{loading ? 'Loading...' : 'No tags found'}</AutocompleteEmpty>
    </AutocompletePopup>
  )
}
