import { textToInlineLeaves } from '@meowdown/core'
import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { GardSelection } from 'wordgard/state'

import { useEditor } from '../context/editor-context.tsx'

import { AutocompletePopup, type AutocompletePopupItem } from './autocomplete-popup.tsx'
import type { TagItem, TagSearchHandler } from './types.ts'

// Match "#tag" with at least one character, so typing a heading ("# ") never
// opens the menu. Do not match "abc#def".
const regex = /(?<!\S)#[\da-z]+$/iu

interface TagMenuProps {
  onTagSearch: TagSearchHandler
}

export function TagMenu({ onTagSearch }: TagMenuProps): ReactElement {
  const editor = useEditor()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<TagItem[]>([])
  const [loading, setLoading] = useState(false)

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
    queueMicrotask(() => {
      void fetchItems(query, controller.signal)
    })
    return () => {
      controller.abort()
    }
  }, [open, query, fetchItems])

  const popupItems = useMemo<AutocompletePopupItem[]>(
    () =>
      items.map((item) => ({
        key: item.tag,
        value: item.tag,
        label: item.label ?? `#${item.tag}`,
        detail: item.detail,
        onSelect: () => {
          const text = `#${item.tag} `
          const { from, to } = editor.state.selection
          editor.dispatch({
            changes: { from, to, insert: textToInlineLeaves(text) },
            selection: GardSelection.cursor(from + text.length),
            scrollIntoView: true,
            userEvent: 'input',
          })
          item.onSelect?.()
        },
      })),
    [editor, items],
  )

  return (
    <AutocompletePopup
      regex={regex}
      testId="tag-menu"
      items={popupItems}
      emptyText={loading ? 'Loading...' : 'No tags found'}
      onOpenChange={setOpen}
      onQueryChange={setQuery}
    />
  )
}
