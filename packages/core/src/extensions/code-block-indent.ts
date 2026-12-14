import { defineKeymap, Priority, withPriority, type PlainExtension } from '@prosekit/core'
import type { Command, EditorState } from '@prosekit/pm/state'

const INDENT = '\t'
const INDENT_PATTERN = /^(?:\t| {1,4})/

interface CodeLine {
  start: number
  text: string
}

/**
 * Returns every code line that the selection touches, or `undefined` when the
 * selection is not inside one code block.
 */
function getSelectedLines(state: EditorState): CodeLine[] | undefined {
  const { $from, $to } = state.selection
  if (!$from.parent.type.spec.code || !$from.sameParent($to)) {
    return
  }

  const lines: CodeLine[] = []
  let start = $from.start()
  for (const text of $from.parent.textContent.split('\n')) {
    const end = start + text.length
    const holdsSelectionStart = start <= $from.pos && $from.pos <= end
    const startsInSelection = $from.pos < start && start < $to.pos
    if (holdsSelectionStart || startsInSelection) {
      lines.push({ start, text })
    }
    start = end + 1
  }
  return lines
}

/**
 * Inside a code block, inserts a tab at the caret, or indents every selected
 * line that has text when the selection is not empty.
 */
const indentCodeBlock: Command = (state, dispatch) => {
  const lines = getSelectedLines(state)
  if (!lines) {
    return false
  }
  if (dispatch) {
    const tr = state.tr
    if (state.selection.empty) {
      tr.insertText(INDENT)
    } else {
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i]
        if (line.text) {
          tr.insertText(INDENT, line.start)
        }
      }
    }
    if (tr.docChanged) {
      dispatch(tr.scrollIntoView())
    }
  }
  return true
}

/**
 * Inside a code block, removes one level of indentation (a tab, or up to four
 * spaces) from every selected line.
 */
const dedentCodeBlock: Command = (state, dispatch) => {
  const lines = getSelectedLines(state)
  if (!lines) {
    return false
  }
  if (dispatch) {
    const tr = state.tr
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i]
      const match = INDENT_PATTERN.exec(line.text)
      if (match) {
        tr.delete(line.start, line.start + match[0].length)
      }
    }
    if (tr.docChanged) {
      dispatch(tr.scrollIntoView())
    }
  }
  return true
}

export function defineCodeBlockIndentKeymap(): PlainExtension {
  return withPriority(
    defineKeymap({ Tab: indentCodeBlock, 'Shift-Tab': dedentCodeBlock }),
    Priority.high,
  )
}
