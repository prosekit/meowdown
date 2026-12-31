import {
  endBlockDrag,
  getDragBlock,
  selectDragBlock,
  startBlockDrag,
  Wordgard,
  type DragBlock,
  GardSelection,
} from '@meowdown/core/wordgard'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'

import { useEditor, useExtension } from '../hooks/wordgard.ts'

import styles from './block-handle.module.css'
import { Icon } from './icon.tsx'

const gutter = Wordgard.theme({ 'wg-content': { paddingInline: 'var(--meowdown-gutter, 3.5rem)' } })

export function BlockHandle() {
  const editor = useEditor()
  const [block, setBlock] = useState<DragBlock & { top: number; left: number }>()
  const [dragging, setDragging] = useState(false)
  const handleRef = useRef<HTMLDivElement>(null)
  const extension = useMemo(
    () => [
      gutter,
      Wordgard.transactionListener.of((transactions, current) => {
        if (
          transactions.some((transaction) => transaction.docChanged) ||
          (!current.state.selection.empty &&
            !(current.state.selection instanceof GardSelection.Node))
        )
          setBlock(undefined)
      }),
    ],
    [],
  )
  useExtension(extension)
  useLayoutEffect(() => {
    const document = editor.dom.ownerDocument
    function move(event: MouseEvent) {
      if (
        dragging ||
        !(event.target instanceof Element) ||
        handleRef.current?.contains(event.target)
      )
        return
      if (
        !editor.contentDOM.contains(event.target) ||
        (!editor.state.selection.empty && !(editor.state.selection instanceof GardSelection.Node))
      ) {
        setBlock(undefined)
        return
      }
      const hit = getDragBlock(editor, event.target)
      if (!hit) return
      const rect = hit.dom.getBoundingClientRect()
      const rtl = getComputedStyle(hit.dom).direction === 'rtl'
      const left = rtl ? rect.right + 4 : rect.left - 24
      setBlock((previous) => {
        return previous?.dom === hit.dom && previous.top === rect.top && previous.left === left
          ? previous
          : { ...hit, top: rect.top, left }
      })
    }
    function hide() {
      if (!dragging) setBlock(undefined)
    }
    document.addEventListener('mousemove', move)
    document.addEventListener('scroll', hide, { capture: true })
    editor.dom.addEventListener('keydown', hide, { capture: true })
    return () => {
      if (dragging) endBlockDrag(editor, 'none')
      document.removeEventListener('mousemove', move)
      document.removeEventListener('scroll', hide, true)
      editor.dom.removeEventListener('keydown', hide, true)
    }
  }, [editor, dragging])
  if (!block) return null
  return (
    <div
      ref={handleRef}
      className={styles.Positioner}
      style={{ position: 'fixed', top: block.top, left: block.left }}
    >
      <div className={styles.Popup} data-testid="block-handle">
        <div
          draggable
          className={styles.Draggable}
          data-testid="block-handle-drag"
          data-dragging={dragging ? '' : undefined}
          onMouseDown={(event) => {
            if (event.button === 0) selectDragBlock(editor, block)
          }}
          onDragStart={(event) => {
            if (!startBlockDrag(editor, block, event.dataTransfer)) event.preventDefault()
            else setDragging(true)
          }}
          onDragEnd={(event) => {
            endBlockDrag(editor, event.dataTransfer.dropEffect)
            setDragging(false)
            setBlock(undefined)
          }}
        >
          <Icon name="grip-vertical" />
        </div>
      </div>
    </div>
  )
}
