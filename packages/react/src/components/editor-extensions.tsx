import {
  defineSearchStatusHandler,
  setSearchQuery,
  updateEditorConfig,
  type EditorConfig,
  type SearchStatusHandler,
} from '@meowdown/core'
import { useDeferredValue, useEffect, useMemo } from 'react'

import { runCommand, useEditor, useExtension } from '../context/editor-context.tsx'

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

  // Initial configuration already belongs to the creation extension. Later
  // updates run outside React's lifecycle.
  useEffect(() => {
    const timer = setTimeout(() => updateEditorConfig(editor, config))
    return () => clearTimeout(timer)
  }, [editor, config])

  // Search has no latency requirement, so a slow device may skip the
  // intermediate values of a fast typist entirely.
  const deferredSearchQuery = useDeferredValue(searchQuery)
  useEffect(() => {
    runCommand(editor, setSearchQuery({ search: deferredSearchQuery, literal: true }))
  }, [editor, deferredSearchQuery])

  useEffect(() => {
    if (!onDocChange) return
    return editor.onDocChange(() => {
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
