import { Plot, type Leaf, type Node, type Pos } from 'wordgard/doc'
import { GardSelection, Transaction, type GardState } from 'wordgard/state'

import { markdownToDoc } from '../converters/md-to-doc.ts'
import { chainCommands, type EditorCommand } from '../editor/command.ts'

import { liftSelection, unsetBlockType } from './base-commands.ts'
import { textToLeaves } from './builders.ts'
import { isInCodeBlock } from './is-in-code-block.ts'
import { replaceCrossBlockSelection } from './list-delete.ts'
import { Paragraph } from './schema.ts'

/** @internal */
export function selectText(anchor: number, head?: number): EditorCommand {
  return (_state, dispatch) => {
    dispatch?.({ selection: GardSelection.range(anchor, head), userEvent: 'select' })
    return true
  }
}

/**
 * Select the text between two positions. A position outside a textblock moves
 * to the nearest text, `bias` (1 forward, -1 backward) first.
 *
 * @internal
 */
export function selectTextBetween(anchor: Pos, head: Pos, bias?: -1 | 1): EditorCommand {
  return (state, dispatch) => {
    const forward = head.pos > anchor.pos
    const headBias = anchor.pos === head.pos && bias ? bias : forward ? -1 : 1
    const headPosition = findTextPosition(state, head, headBias)
    const anchorPosition =
      anchor.pos === head.pos
        ? headPosition
        : findTextPosition(state, anchor, headBias === 1 ? -1 : 1)
    dispatch?.({
      selection: GardSelection.range(anchorPosition, headPosition),
      userEvent: 'select',
    })
    return true
  }
}

function findTextPosition(state: GardState, pos: Pos, bias: -1 | 1): number {
  if (pos.parent.node.inlineContent) return pos.pos
  return GardSelection.near(state, pos.pos, bias, bias).head
}

/** @internal */
export function insertMarkdown(markdown: string): EditorCommand {
  return (state, dispatch) => {
    if (!markdown.trim()) return false
    const { content } = markdownToDoc(markdown)
    if (content.length === 0) return false
    if (dispatch) {
      const [first] = content
      const isSingleParagraph =
        content.length === 1 && first.isPlot && first.type === Paragraph.type
      dispatch({
        ...(isSingleParagraph ? insertInline(state, first.content) : insertBlocks(state, content)),
        scrollIntoView: true,
        userEvent: 'input',
      })
    }
    return true
  }
}

function insertInline(state: GardState, content: readonly Node[]): Transaction.Spec {
  const { from } = state.selection
  return {
    changes: { from, fit: content },
    selection: (context, changes) => {
      return GardSelection.near(context, changes.mapPos(from, 1), -1, -1)
    },
  }
}

/**
 * Insert blocks at the start of the selection. The text after that position
 * continues the last inserted textblock.
 */
function insertBlocks(state: GardState, blocks: readonly Node[]): Transaction.Spec {
  const { from } = state.sel
  const { textblockParent: block, parent, pos } = from
  const container = (block ?? parent).parent
  const last = blocks[blocks.length - 1]
  if (
    !block ||
    block.start !== parent.start ||
    !container ||
    !blocks.every((node) => state.schema.canContain(container.type, node.type))
  ) {
    return insertInline(state, blocks)
  }

  const isAtStart = pos === block.start
  const tail = state.doc.slice(pos, block.end) as Node[]
  const openDepth = getOpenDepth(last)
  const canMerge = openDepth > 0
  const nodes = canMerge ? [...blocks.slice(0, -1), appendInline(last as Plot, tail)] : blocks
  const insertFrom = isAtStart ? block.before : pos
  const nodesFrom = isAtStart ? block.before : pos + 1
  const nodesTo = nodesFrom + nodes.reduce((total, node) => total + node.length, 0)
  const rest = canMerge || tail.length === 0 ? [] : [block.tag.create(tail)]
  const tailLength = block.end - pos

  return {
    changes: {
      from: insertFrom,
      to: block.after,
      insert: [...(isAtStart ? [] : [Plot.End]), ...nodes, ...rest],
    },
    selection: (context) => {
      return canMerge
        ? GardSelection.cursor(nodesTo - openDepth - tailLength, -1)
        : GardSelection.near(context, nodesTo, -1, rest.length > 0 ? 1 : -1)
    },
  }
}

/**
 * The number of plots that end together with the last textblock of `node`, or 0
 * when `node` does not end in a textblock that can take more text.
 */
function getOpenDepth(node: Node): number {
  let depth = 0
  for (let current: Node | null = node; current?.isPlot; current = current.lastChild) {
    depth += 1
    if (current.isTextblock) return depth
  }
  return 0
}

function appendInline(plot: Plot, inline: readonly Node[]): Plot {
  if (plot.isTextblock) return plot.tag.create([...plot.content, ...inline])
  const last = plot.content[plot.content.length - 1] as Plot
  return plot.tag.create([...plot.content.slice(0, -1), appendInline(last, inline)])
}

/**
 * Marks a transaction that inserted menu trigger text without typing. An
 * autocomplete menu may open for it.
 *
 * @internal
 */
export const triggerInserted: Transaction.Annotation.Type<boolean> =
  /* @__PURE__ */ Transaction.Annotation.define<boolean>('meowdown-trigger-inserted')

/**
 * Inserts menu trigger text (`/`, `[[`, `@`, `#`) at the cursor and opens the
 * matching autocomplete menu in the same transaction. The menus normally only
 * open while the user is typing, so a host inserting the trigger itself (e.g.
 * from a toolbar button) must go through this command instead of a plain
 * `insertText`. When a non-space character sits right before the caret, a
 * space is inserted first so the trigger can match, like a user would type
 * it. In a code block, where no menu can open, the command does nothing.
 *
 * @internal
 */
export function insertTrigger(text: string): EditorCommand {
  return (state, dispatch) => {
    if (!text) return false
    if (isInCodeBlock(state)) return false
    if (dispatch) {
      const { from } = state.sel
      const { to } = state.selection
      const before = from.nodeBefore
      const needsSpace =
        before?.isLeaf && before.isText ? !/\s$/u.test(before.param as string) : false
      const content: Leaf[] = textToLeaves(needsSpace ? ` ${text}` : text)
      dispatch({
        changes: state.selection.replaceWith(content),
        selection: (context, changes) => {
          return GardSelection.near(context, changes.mapPos(to, 1), -1, -1)
        },
        ...replaceCrossBlockSelection(state, content),
        annotations: triggerInserted.of(true),
        scrollIntoView: true,
        userEvent: 'input',
      })
    }
    return true
  }
}

/**
 * Turns the current block into plain text, peeling one layer per call: a
 * non-paragraph textblock becomes a paragraph, then a paragraph in a list
 * loses its marker, then a paragraph in a blockquote lifts out of it.
 *
 * @internal
 */
export function turnIntoText(): EditorCommand {
  return chainCommands(unsetBlockType(), liftSelection)
}

/** @internal */
export function scrollIntoView(): EditorCommand {
  return (_state, dispatch) => {
    dispatch?.({ scrollIntoView: true })
    return true
  }
}

/**
 * Deletes the block at `pos` and puts the caret where it was. A block that is
 * the only child of its parent gives way to an empty default block (usually a
 * paragraph), since the parent cannot be left empty.
 *
 * @internal
 */
export function deleteBlock(pos: number): EditorCommand {
  return (state, dispatch) => {
    const { parent, nodeAfter } = state.doc.resolve(pos)
    if (!nodeAfter) return false
    const isOnlyChild =
      parent.content.length === 1 && state.schema.canContain(parent.type, Paragraph.type)
    dispatch?.({
      changes: {
        from: pos,
        to: pos + nodeAfter.length,
        insert: isOnlyChild ? [Paragraph.create()] : [],
      },
      selection: (context) => {
        return GardSelection.near(context, Math.min(pos, context.doc.length), 1, 1)
      },
      scrollIntoView: true,
      userEvent: 'delete',
    })
    return true
  }
}
