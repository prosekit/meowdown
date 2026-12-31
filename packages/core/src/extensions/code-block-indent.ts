import type { Command } from 'wordgard/command'
import { Leaf, Node, type ChangeSet } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'

import { defineKeymap, Priority, withPriority } from '../editor.ts'
import { getPlotText } from '../schema/index.ts'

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
  const from = state.sel.from
  const to = state.sel.to
  const fromBlock = from.textblockParent
  const toBlock = to.textblockParent
  if (
    !fromBlock ||
    !toBlock ||
    !fromBlock.type.hasRole(Node.Role.Code) ||
    fromBlock.before !== toBlock.before
  ) {
    return undefined
  }

  const lines: CodeLine[] = []
  let start = fromBlock.start
  for (const text of getPlotText(fromBlock.node).split('\n')) {
    const end = start + text.length
    const holdsSelectionStart = start <= from.pos && from.pos <= end
    const startsInSelection = from.pos < start && start < to.pos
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
export const indentCodeBlock: Command.Pure = ({ state }) => {
  const lines = getSelectedLines(state)
  if (!lines) {
    return false
  }

  if (state.selection.empty) {
    const pos = state.selection.from
    return {
      changes: { from: pos, to: pos, insert: [Leaf.text(INDENT)] },
      selection: GardSelection.cursor(pos + INDENT.length),
      scrollIntoView: true,
      userEvent: 'input',
    }
  }

  const changes: ChangeSet.Change[] = []
  for (const line of lines) {
    if (line.text) {
      changes.push({ from: line.start, to: line.start, insert: [Leaf.text(INDENT)] })
    }
  }
  if (changes.length === 0) {
    return false
  }
  return {
    changes,
    scrollIntoView: true,
    userEvent: 'input',
  }
}

/**
 * Inside a code block, removes one level of indentation (a tab, or up to four
 * spaces) from every selected line.
 */
export const dedentCodeBlock: Command.Pure = ({ state }) => {
  const lines = getSelectedLines(state)
  if (!lines) {
    return false
  }

  const changes: ChangeSet.Change[] = []
  for (const line of lines) {
    const match = INDENT_PATTERN.exec(line.text)
    if (match) {
      changes.push({ from: line.start, to: line.start + match[0].length })
    }
  }
  if (changes.length === 0) {
    return false
  }
  return {
    changes,
    scrollIntoView: true,
    userEvent: 'delete',
  }
}

export function defineCodeBlockIndentKeymap(): GardState.Extension {
  return withPriority(
    defineKeymap({
      Tab: (wg) => indentCodeBlock(wg, null),
      'Shift-Tab': (wg) => dedentCodeBlock(wg, null),
    }),
    Priority.high,
  )
}
