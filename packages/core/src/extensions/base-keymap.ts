import {
  Command,
  createTextblock,
  deleteEmptyPlot,
  deleteUnit,
  deleteWord,
  enter,
  enterInCode,
  insertText,
  joinBackward,
  joinForward,
  liftEmptyBlock,
  splitTextblock,
} from 'wordgard/command'
import { Node, Plot, type Pos } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { chainCommands } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

import { selectAll, selectBlock } from './base-commands.ts'
import { serializeClipboardSelection } from './clipboard.ts'
import {
  createSelectionDeletion,
  isTableEdgeSelection,
  replaceCrossBlockSelection,
} from './list-delete.ts'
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
  if (!state.selection.isCursor) return createSelectionDeletion(state)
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
 * Replace a selected block with an empty paragraph, or delete a selection that
 * starts and ends in different blocks. This leaves a caret in the first block.
 */
function collapseSelectedBlocks(view: Wordgard): boolean {
  const { state } = view
  const { selection } = state
  if (state.readOnly) return false
  if (selection instanceof GardSelection.Node) {
    const { from, to, node } = selection
    if (!node.isBlock || !state.schema.canContain(state.sel.from.parent.type, Paragraph.type)) {
      return false
    }
    view.dispatch({
      changes: { from, to, insert: [Paragraph.create()] },
      selection: GardSelection.cursor(from + 1),
      userEvent: 'delete.selection',
    })
    return true
  }
  const replacement = replaceCrossBlockSelection(state, [])
  if (!replacement) return false
  view.dispatch({ ...replacement, userEvent: 'delete.selection' })
  return true
}

/**
 * Text typed over selected blocks. The range that the browser reports for such a
 * selection can be different. The deletion is a transaction of its own that is
 * not an `input`, so that Wordgard uses the state selection, and not the native
 * one, for the text typed before the next flush.
 */
const insertOverSelectedBlocks: Command<{
  from: number
  to: number
  insert: string
  userEvent: string
}> = (view, input) => {
  if (!input.insert || !collapseSelectedBlocks(view)) return false
  const { from, to } = view.state.selection
  const insertion = insertText(view, { ...input, from, to })
  if (typeof insertion !== 'boolean') view.dispatch(insertion)
  return true
}

/**
 * An input method composes at a caret.
 */
function handleCompositionStart(_event: CompositionEvent, view: Wordgard): void {
  if (collapseSelectedBlocks(view)) view.flush()
}

/**
 * The paste handlers replace a range, which removes the cells of a table. They
 * run after this one and paste at the caret.
 */
function handlePaste(view: Wordgard): boolean {
  if (isTableEdgeSelection(view.state)) collapseSelectedBlocks(view)
  return false
}

/**
 * Cut text with the deletion of Backspace. The Wordgard handler removes the
 * cells of a table.
 */
function handleCut(event: ClipboardEvent, view: Wordgard): boolean {
  const { state } = view
  if (!event.clipboardData || !(state.selection instanceof GardSelection.Text)) return false
  const deletion = createSelectionDeletion(state)
  if (!deletion) return false
  const { text, html } = serializeClipboardSelection(state)
  event.clipboardData.clearData()
  event.clipboardData.setData('text/plain', text)
  event.clipboardData.setData('text/html', html)
  view.dispatch({ ...deletion, userEvent: 'delete.cut' })
  return true
}

/**
 * The block-level behavior of Enter, Backspace, and Delete, and a `Mod-a` that
 * selects the current block before the whole document.
 */
export function defineBaseKeymap(): GardState.Extension {
  return [
    // This comes before the observers that prepare the caret for a composition.
    GardState.prec.high(Wordgard.domEventObserver('compositionstart', handleCompositionStart)),
    GardState.prec.high(Wordgard.pasteHandler.of(handlePaste)),
    GardState.prec.low([
      defineKeymap({ 'Mod-a': chainCommands(selectBlock(), selectAll()) }),
      Command.handler(enter, ({ state }) => handleEnter(state)),
      Command.handler(insertText, insertOverSelectedBlocks),
      Wordgard.domEventHandler('cut', handleCut),
      [deleteUnit, deleteWord].map((command) => {
        return Command.handler(command, ({ state }, direction) => {
          return deleteAcrossBoundary(state, direction === 'backward' ? -1 : 1)
        })
      }),
    ]),
  ]
}
