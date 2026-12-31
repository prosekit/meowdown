import {
  defineSearchStatusHandler,
  updateEditorConfig,
  type EditorConfig,
  type SearchStatusHandler,
} from '@meowdown/core'
import { useDeferredValue, useEffect, useMemo } from 'react'

import { useEditor, useExtension } from '../hooks/use-editor.tsx'

interface EditorExtensionsProps {
  config: EditorConfig
  searchQuery: string
  onDocChange?: VoidFunction
  onSearchChange?: SearchStatusHandler
}

// A leaf that renders nothing and holds reactive configuration effects,
// so the parent editor keeps its lifecycle work in one place.
export function EditorExtensions({
  config,
  searchQuery,
  onDocChange,
  onSearchChange,
}: EditorExtensionsProps): null {
  const editor = useEditor()

  // Initial configuration already belongs to the creation extension.
  useEffect(() => {
    updateEditorConfig(editor, config)
  }, [editor, config])

  // Search has no latency requirement, so a slow device may skip the
  // intermediate values of a fast typist entirely. `literal` turns off the
  // escape-sequence handling: a find bar takes text, so a typed `\n` is a
  // backslash and an `n`.
  const deferredSearchQuery = useDeferredValue(searchQuery)
  useEffect(() => {
    editor.commands.setSearchQuery({ search: deferredSearchQuery, literal: true })
  }, [editor, deferredSearchQuery])

  useEffect(() => {
    if (!onDocChange) return
    return editor.onUpdate((_state, transactions) => {
      if (!transactions.some((transaction) => transaction.docChanged)) return
      try {
        onDocChange()
      } catch (error) {
        reportError(error)
      }
    })
  }, [editor, onDocChange])

  const searchStatusExtension = useMemo(
    () => (onSearchChange ? defineSearchStatusHandler(onSearchChange) : null),
    [onSearchChange],
  )
  useExtension(searchStatusExtension)

  return null
}
