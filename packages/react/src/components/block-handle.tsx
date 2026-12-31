import {
  endBlockDrag,
  getDragBlock,
  selectDragBlock,
  startBlockDrag,
  Wordgard,
  type DragBlock,
  GardSelection,
} from '@meowdown/core/wordgard'
import { useLayoutEffect, useMemo, useState } from 'react'

import { useEditor, useExtension } from '../hooks/wordgard.ts'

import styles from './block-handle.module.css'
import { Icon } from './icon.tsx'
import { useHandlePosition } from './use-handle-position.ts'

const gutter = Wordgard.theme({ 'wg-content': { paddingInline: 'var(--meowdown-gutter, 3.5rem)' } })

export function BlockHandle() {
  const editor = useEditor()
  const {
    ref: handleRef,
    position: block,
    show: setBlock,
    hide: hideBlock,
    visible,
  } = useHandlePosition<DragBlock & { top: number; left: number }>()
  const [dragging, setDragging] = useState(false)
  const extension = useMemo(
    () => [
      gutter,
      Wordgard.transactionListener.of((transactions, current) => {
        if (
          transactions.some((transaction) => transaction.docChanged) ||
          (!current.state.selection.empty &&
            !(current.state.selection instanceof GardSelection.Node))
        )
          hideBlock()
      }),
    ],
    [hideBlock],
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
        hideBlock()
        return
      }
      const hit = getDragBlock(editor, event.target)
      if (!hit) return
      const rect = hit.dom.getBoundingClientRect()
      const style = getComputedStyle(hit.dom)
      const rtl = style.direction === 'rtl'
      const left = Math.round(rtl ? rect.right + 6 : rect.left - 26)
      const top = Math.floor(
        rect.top +
          (Math.min(rect.height, parseFloat(style.lineHeight) || rect.height) - 24) / 2 +
          parseFloat(style.paddingTop),
      )
      setBlock((previous) => {
        return previous?.dom === hit.dom && previous.top === top && previous.left === left
          ? previous
          : { ...hit, top, left }
      })
    }
    function hide() {
      if (!dragging) hideBlock()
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
  }, [editor, dragging, handleRef, hideBlock, setBlock])
  if (!block) return null
  return (
    <div
      ref={handleRef}
      className={styles.Positioner}
      style={{ transform: 'translate(' + block.left + 'px, ' + block.top + 'px)' }}
      inert={!visible}
    >
      <div
        className={styles.Popup}
        data-state={visible ? 'open' : 'closed'}
        data-testid="block-handle"
      >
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
            hideBlock()
          }}
        >
          <Icon name="grip-vertical" />
        </div>
      </div>
    </div>
  )
}
