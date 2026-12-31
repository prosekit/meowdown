import type { TypedEditor } from '@meowdown/core'
import { useCallback, useSyncExternalStore, type ReactElement } from 'react'

import { useEditor } from '../context/editor-context.tsx'

import styles from './drop-indicator.module.css'

export interface DropIndicatorRect {
  left: number
  top: number
  width: number
  height: number
}

const editorRects = new WeakMap<TypedEditor, DropIndicatorRect | null>()
const editorListeners = new WeakMap<TypedEditor, Set<() => void>>()

export function setDropIndicatorForEditor(
  editor: TypedEditor,
  rect: DropIndicatorRect | null,
): void {
  editorRects.set(editor, rect)
  const set = editorListeners.get(editor)
  if (set) {
    for (const listener of set) {
      listener()
    }
  }
}

export function DropIndicator(): ReactElement | null {
  const editor = useEditor()

  const subscribe = useCallback(
    (listener: () => void) => {
      let set = editorListeners.get(editor)
      if (!set) {
        set = new Set()
        editorListeners.set(editor, set)
      }
      set.add(listener)
      return () => {
        set.delete(listener)
      }
    },
    [editor],
  )

  const getSnapshot = useCallback(() => editorRects.get(editor) ?? null, [editor])

  const rect = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  if (!rect) return null

  return (
    <div
      className={styles.DropIndicator}
      data-testid="drop-indicator"
      style={{
        position: 'fixed',
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        pointerEvents: 'none',
      }}
    />
  )
}
