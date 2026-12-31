import { observeBlockDrop } from '@meowdown/core/wordgard'
import { useLayoutEffect, useState } from 'react'

import { useEditor } from '../hooks/wordgard.ts'

import styles from './drop-indicator.module.css'

export function DropIndicator() {
  const editor = useEditor()
  const [rect, setRect] = useState<DOMRect>()
  useLayoutEffect(() => observeBlockDrop(editor, setRect), [editor])
  if (!rect) return null
  return (
    <div
      className={styles.DropIndicator}
      data-testid="drop-indicator"
      style={{
        position: 'fixed',
        pointerEvents: 'none',
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      }}
    />
  )
}
