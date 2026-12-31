import { textToInlineLeaves } from '@meowdown/core'
import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { GardSelection } from 'wordgard/state'

import { useEditor } from '../context/editor-context.tsx'

import { AutocompletePopup, type AutocompletePopupItem } from './autocomplete-popup.tsx'
import type { WikilinkItem, WikilinkSearchHandler } from './types.ts'

// Open the wikilink menu on either "[[" or "@", and close on "[" or "]".
const regex = /(?:\[\[[^[\]]*|(?<!\S)@(?:[^[\]\s][^[\]]*)?)$/u

function queryFromRegexMatch(match: RegExpExecArray): string {
  return match[0].replace(/^(?:\[\[|@)/, '').trim()
}

interface WikilinkMenuProps {
  onWikilinkSearch: WikilinkSearchHandler
}

export function WikilinkMenu({ onWikilinkSearch }: WikilinkMenuProps): ReactElement {
  const editor = useEditor()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<WikilinkItem[]>([])
  const [loading, setLoading] = useState(false)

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
        key: item.target,
        value: item.target,
        label: item.label ?? item.target,
        detail: item.detail,
        detailTitle: item.detail,
        onSelect: () => {
          const text = `[[${item.target}]]`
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
      testId="wikilink-menu"
      items={popupItems}
      emptyText={loading ? 'Loading...' : 'No notes found'}
      followCursor
      queryBuilder={queryFromRegexMatch}
      onOpenChange={setOpen}
      onQueryChange={setQuery}
    />
  )
}
