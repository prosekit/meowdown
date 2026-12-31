import {
  Command,
  createTextblock,
  deleteEmptyPlot,
  deleteSelection,
  deleteUnit,
  deleteWord,
  enter,
  enterInCode,
  joinBackward,
  joinForward,
  liftEmptyBlock,
  splitTextblock,
} from 'wordgard/command'
import { Node, Plot, type Pos } from 'wordgard/doc'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { chainCommands } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

import { selectAll, selectBlock } from './base-commands.ts'
import { Paragraph } from './schema.ts'

type CommandResult = Transaction.Spec | false

/**
 * With a block selected, open an empty paragraph next to it: before the block
 * when it comes first in its parent, after it otherwise.
 */
function createParagraphNear(state: GardState): CommandResult {
  const { selection, sel, schema } = state
  if (!(selection instanceof GardSelection.Node) || !selection.node.isBlock) return false
  const { from, to } = sel
  if (!schema.canContain(from.parent.type, Paragraph.type)) return false
  const isFirst = from.index === 0 && to.index < to.parent.content.length
  const position = isFirst ? from.pos : to.pos
  return {
    changes: { from: position, insert: [Paragraph.create()] },
    selection: GardSelection.cursor(position + 1),
    scrollIntoView: true,
    userEvent: 'insert.textblock',
  }
}

function insertAfterEmptyBlock(state: GardState, block: Pos.Plot): CommandResult {
  return {
    changes: { from: block.after, insert: [Paragraph.create()] },
    selection: GardSelection.cursor(block.after + 1),
    scrollIntoView: true,
    userEvent: 'split.textblock',
  }
}

/**
 * Enter in an empty textblock. In the middle of a container, split the
 * container before the block. At an edge, lift the block out of the container.
 */
function leaveEmptyBlock(state: GardState): CommandResult {
  const { selection, sel, schema } = state
  const block = sel.head.textblockParent
  if (!selection.isCursor || !block?.parent || block.node.contentLength > 0) return false
  const container = block.parent
  if (
    container.parent &&
    !container.type.isolating &&
    !block.isFirst &&
    !block.isLast &&
    schema.canContain(container.parent.type, container.type)
  ) {
    return {
      changes: { from: block.before, insert: [Plot.End, container.tag] },
      selection: GardSelection.cursor(block.start + 2),
      scrollIntoView: true,
      userEvent: 'split',
    }
  }
  const lifted = liftEmptyBlock(state, false)
  if (lifted) return lifted
  // An empty heading stays a heading.
  if (block.type !== Paragraph.type && schema.canContain(container.type, Paragraph.type)) {
    return insertAfterEmptyBlock(state, block)
  }
  return false
}

function handleEnter(state: GardState): CommandResult {
  if (state.readOnly) return false
  const { parent } = state.sel.head
  if (parent.type.hasRole(Node.Role.Code)) return enterInCode(state)
  return (
    createParagraphNear(state) ||
    createTextblock(state) ||
    leaveEmptyBlock(state) ||
    splitTextblock(state, false)
  )
}

/**
 * Find the boundary that the caret touches in the given direction: a position
 * between two sibling blocks, or `undefined` at the edge of an isolating plot
 * or of the document.
 */
function findSiblingBoundary(block: Pos.Plot, direction: -1 | 1): Pos | undefined {
  for (let plot = block; plot.parent && !plot.type.isolating; plot = plot.parent) {
    if (direction < 0 ? !plot.isFirst : !plot.isLast) {
      return plot.doc.resolve(direction < 0 ? plot.before : plot.after)
    }
  }
  return undefined
}

/**
 * Delete across a block boundary: join two textblocks, or select a neighbor
 * that has no text to join. Returns `false` when the caret is not at a boundary.
 */
function deleteAcrossBoundary(state: GardState, direction: -1 | 1): boolean | Transaction.Spec {
  if (state.readOnly) return false
  if (!state.selection.isCursor) return deleteSelection(state)
  const { head } = state.sel
  const block = head.textblockParent
  if (!block || !(direction < 0 ? head.isAtStart(block) : head.isAtEnd(block))) return false
  const boundary = findSiblingBoundary(block, direction)
  // Claim the key, so that the default handler does not restructure the block.
  if (!boundary) return true
  const joined = direction < 0 ? joinBackward(state) : joinForward(state)
  if (joined) return joined
  const neighbor = direction < 0 ? boundary.nodeBefore : boundary.nodeAfter
  if (!neighbor?.type.isSelectable) return true
  if (direction > 0 && block.node.contentLength === 0) return deleteEmptyPlot(state, 1)
  const position = direction < 0 ? boundary.pos - neighbor.length : boundary.pos
  return {
    selection: GardSelection.node(position, neighbor),
    scrollIntoView: true,
    userEvent: 'select',
  }
}

/**
 * The block-level behavior of Enter, Backspace, and Delete, and a `Mod-a` that
 * selects the current block before the whole document.
 */
export function defineBaseKeymap(): GardState.Extension {
  return GardState.prec.low([
    defineKeymap({ 'Mod-a': chainCommands(selectBlock(), selectAll()) }),
    Command.handler(enter, ({ state }) => handleEnter(state)),
    [deleteUnit, deleteWord].map((command) => {
      return Command.handler(command, ({ state }, direction) => {
        return deleteAcrossBoundary(state, direction === 'backward' ? -1 : 1)
      })
    }),
  ])
}
