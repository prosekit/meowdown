import {
  Command,
  insertLineBreak as insertLineBreakCommand,
  splitTextblock,
} from 'wordgard/command'
import type { Pos } from 'wordgard/doc'
import { GardSelection, Transaction, type GardState } from 'wordgard/state'

import { chainCommands, fromWordgardCommand, type EditorCommand } from '../editor/command.ts'
import { executeCommand } from '../utils/execute-command.ts'
import { isAfterLineBreak, isBeforeLineBreak } from '../utils/line-break.ts'

import { insertCodeLineBreak } from './code-block-enter.ts'
import { exitCodeBlockAtEnd } from './code-block-exit.ts'
import { enterInList } from './list-commands.ts'
import { replaceCrossBlockSelection } from './list-delete.ts'
import { isNodeOfType } from './node-names.ts'
import { LineBreak } from './schema.ts'

// Only a paragraph can hold a soft break. A heading ends where its line does
// (only a parsed setext heading spans one), and a table cell serializes as a
// single row line, so the cell writer folds a newline into a space.
function canHoldSoftBreak(pos: Pos): boolean {
  return isNodeOfType(pos.parent.node, 'paragraph')
}

// What Enter does at a caret `splitPendingSoftBreak` admits. The rest of the
// editor's Enter chain cannot fire there: a line break always sits beside the
// caret, so the paragraph is neither code nor empty.
const splitBlockOnEnter = /* @__PURE__ */ chainCommands(
  enterInList,
  /* @__PURE__ */ fromWordgardCommand(({ state }) => splitTextblock(state, false)),
)

// A caret already sitting beside a soft break: markdown cannot hold a blank
// line inside a paragraph, so make the block split now instead of leaving a
// break that becomes one on the next load. Split first, then drop the break,
// which the split leaves at the end of the first block when it was in front of
// the caret and at the start of the second when it was behind.
const splitPendingSoftBreak: EditorCommand = (state, dispatch) => {
  const caret = state.sel.from
  if (state.readOnly || !state.selection.isCursor || !canHoldSoftBreak(caret)) return false
  const inFront = isAfterLineBreak(caret)
  if (!inFront && !isBeforeLineBreak(caret)) return false
  let split: Transaction.Spec | undefined
  const handled = splitBlockOnEnter(state, (candidate) => {
    split = candidate
  })
  if (!handled || split == null) return false
  if (dispatch == null) return true
  const start = inFront ? caret.pos - 1 : caret.pos
  const side = inFront ? -1 : 1
  const transaction = state.update(split)
  const { changes } = transaction
  const from = changes.mapPos(start, side)
  const to = changes.mapPos(start + 1, side)
  // No `userEvent`: the history joins the two presses into one undo step only
  // without one.
  dispatch(
    Transaction.merge(
      state,
      { changes, selection: transaction.newSelection },
      { changes: { from, to }, sequential: true, scrollIntoView: true },
    ),
  )
  return true
}

const insertSoftBreakLeaf: EditorCommand = (state, dispatch) => {
  if (state.readOnly || !canHoldSoftBreak(state.sel.from)) return false
  dispatch?.({
    changes: state.selection.replaceWith(LineBreak),
    selection: GardSelection.cursor(state.selection.from + 1),
    ...replaceCrossBlockSelection(state, [LineBreak]),
    scrollIntoView: true,
  })
  return true
}

const softBreakCommand = /* @__PURE__ */ chainCommands(
  insertCodeLineBreak,
  splitPendingSoftBreak,
  insertSoftBreakLeaf,
)

const shiftEnterCommand = /* @__PURE__ */ chainCommands(exitCodeBlockAtEnd, softBreakCommand)

/**
 * Insert a markdown soft line break at the caret. In a code block it writes
 * the newline plain Enter writes there. On a caret that already sits beside a
 * soft break it splits the block instead, because a paragraph cannot hold a
 * blank line.
 */
export function insertSoftBreak(): EditorCommand {
  return softBreakCommand
}

/**
 * Handle Shift-Enter. This handles the command that Wordgard binds to the key,
 * because a software keyboard reports it only as `beforeinput`.
 */
export function defineSoftBreak(): GardState.Extension {
  return Command.handler(insertLineBreakCommand, (view) => {
    executeCommand(view, shiftEnterCommand)
    // The default handler would put a break in a heading or a table cell.
    return true
  })
}
