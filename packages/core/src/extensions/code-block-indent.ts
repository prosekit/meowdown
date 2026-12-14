import { defineKeymap, Priority, withPriority, type PlainExtension } from '@prosekit/core'
import type { Command, EditorState } from '@prosekit/pm/state'

const INDENT = '\t'
const INDENT_PATTERN = /^(?:\t| {1,4})/

/**
 * Returns the document position of the start of every code line that the
 * selection touches, or `undefined` when the selection is not inside one code
 * block.
 */
function getSelectedLineStarts(state: EditorState): number[] | undefined {
  const { $from, $to } = state.selection
  if (!$from.parent.type.spec.code || !$from.sameParent($to)) {
    return
  }

  const text = $from.parent.textContent
  const blockStart = $from.start()
  const endOffset = $to.parentOffset

  let offset = text.lastIndexOf('\n', $from.parentOffset - 1) + 1
  const lineStarts = [blockStart + offset]
  while (true) {
    offset = text.indexOf('\n', offset) + 1
    if (offset === 0 || offset >= endOffset) {
      return lineStarts
    }
    lineStarts.push(blockStart + offset)
  }
}

/**
 * Inside a code block, inserts a tab at the caret, or indents every selected
 * line when the selection is not empty.
 */
export const indentCodeBlock: Command = (state, dispatch) => {
  const lineStarts = getSelectedLineStarts(state)
  if (!lineStarts) {
    return false
  }
  if (dispatch) {
    const tr = state.tr
    if (state.selection.empty) {
      tr.insertText(INDENT)
    } else {
      for (let i = lineStarts.length - 1; i >= 0; i--) {
        tr.insertText(INDENT, lineStarts[i])
      }
    }
    dispatch(tr.scrollIntoView())
  }
  return true
}

/**
 * Inside a code block, removes one level of indentation (a tab, or up to four
 * spaces) from every line that the selection touches.
 */
export const dedentCodeBlock: Command = (state, dispatch) => {
  const lineStarts = getSelectedLineStarts(state)
  if (!lineStarts) {
    return false
  }
  if (dispatch) {
    const tr = state.tr
    const blockStart = state.selection.$from.start()
    const text = state.selection.$from.parent.textContent
    for (let i = lineStarts.length - 1; i >= 0; i--) {
      const lineStart = lineStarts[i]
      const match = INDENT_PATTERN.exec(text.slice(lineStart - blockStart))
      if (match) {
        tr.delete(lineStart, lineStart + match[0].length)
      }
    }
    dispatch(tr.scrollIntoView())
  }
  return true
}

export function defineCodeBlockIndentKeymap(): PlainExtension {
  return withPriority(
    defineKeymap({ Tab: indentCodeBlock, 'Shift-Tab': dedentCodeBlock }),
    Priority.high,
  )
}
