import { Leaf, type ChangeSet } from 'wordgard/doc'
import { GardSelection, GardState } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

import { getSelectedCodeBlock } from './code-block-tag.ts'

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
function getSelectedLines(state: GardState): CodeLine[] | undefined {
  const codeBlock = getSelectedCodeBlock(state)
  if (!codeBlock) return

  const { from, to } = state.selection
  const lines: CodeLine[] = []
  let start = codeBlock.start
  for (const text of codeBlock.node.textContent().split('\n')) {
    const end = start + text.length
    const holdsSelectionStart = start <= from && from <= end
    const startsInSelection = from < start && start < to
    if (holdsSelectionStart || startsInSelection) {
      lines.push({ start, text })
    }
    start = end + 1
  }
  return lines
}

function createIndentCommand(
  userEvent: string,
  getChanges: (state: GardState, lines: readonly CodeLine[]) => ChangeSet.Change[],
): EditorCommand {
  return (state, dispatch) => {
    const lines = getSelectedLines(state)
    if (!lines) return false
    if (!dispatch || state.readOnly) return true
    const changes = getChanges(state, lines)
    if (changes.length > 0) {
      const { anchor, head } = state.selection
      dispatch({
        changes,
        selection: (_context, changeSet) => {
          return GardSelection.range(changeSet.mapPos(anchor, 1), changeSet.mapPos(head, 1))
        },
        scrollIntoView: true,
        userEvent,
      })
    }
    return true
  }
}

/**
 * Inside a code block, inserts a tab at the caret, or indents every selected
 * line that has text when the selection is not empty.
 */
const indentCodeBlock = /* @__PURE__ */ createIndentCommand('input.indent', (state, lines) => {
  const insert = [Leaf.text(INDENT)]
  if (state.selection.empty) return [{ from: state.selection.head, insert }]
  return lines.filter((line) => line.text).map((line) => ({ from: line.start, insert }))
})

/**
 * Inside a code block, removes one level of indentation (a tab, or up to four
 * spaces) from every selected line.
 */
const dedentCodeBlock = /* @__PURE__ */ createIndentCommand('delete.dedent', (_state, lines) => {
  return lines.flatMap(({ start, text }) => {
    const match = INDENT_PATTERN.exec(text)
    return match ? { from: start, to: start + match[0].length } : []
  })
})

export function defineCodeBlockIndentKeymap(): GardState.Extension {
  return GardState.prec.high(defineKeymap({ Tab: indentCodeBlock, 'Shift-Tab': dedentCodeBlock }))
}
