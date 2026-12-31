import type { Node, Plot, Pos } from 'wordgard/doc'
import { GardSelection, Transaction } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'

import {
  getIndexAt,
  getListAttrs,
  getPosAtIndex,
  getSharedDepth,
  isCollapsedListNode,
  isListNode,
  isWholeDocSelected,
  ListTransform,
} from './list-transform.ts'

/**
 * A bullet is collapsible when it has descendants to hide: the first child is the
 * item's own content and the rest (a nested list or extra blocks) collapse away.
 * Only bullets fold in v1; their fold state round-trips through the `+` marker.
 */
export function isCollapsibleBullet(node: Plot): boolean {
  return (
    isListNode(node) &&
    getListAttrs(node).kind === 'bullet' &&
    node.content.length >= 2 &&
    !isListNode(node.content[0])
  )
}

/**
 * The depth of the outermost collapsed item that hides `pos`, if any.
 */
function findHidingDepth(pos: Pos, minDepth: number): number | undefined {
  for (let depth = minDepth; depth <= pos.depth; depth++) {
    if (isCollapsedListNode(pos.parentAt(depth).node) && getIndexAt(pos, depth) >= 1) return depth
  }
  return undefined
}

/**
 * When one end of the selection is hidden, put the caret at the end of the
 * visible block of the collapsed item.
 */
export function moveSelectionOutOfCollapsed(transform: ListTransform): void {
  const { from, to } = transform
  for (const [pos, minDepth] of [
    [from, 0],
    [to, getSharedDepth(from, to.pos)],
  ] as const) {
    const depth = findHidingDepth(pos, minDepth)
    if (depth != null) {
      transform.selectNear(getPosAtIndex(pos, 1, depth), -1)
      return
    }
  }
}

/**
 * When one end of the selection is hidden, expand the item that hides it.
 */
export function expandCollapsedAtSelection(transform: ListTransform): void {
  const { from, to } = transform
  for (const [pos, minDepth] of [
    [from, 0],
    [to, getSharedDepth(from, to.pos)],
  ] as const) {
    const depth = findHidingDepth(pos, minDepth)
    if (depth != null) {
      transform.setListAttrs(pos.parentAt(depth).before, { collapsed: false })
      return
    }
  }
}

export interface ToggleCollapsedOptions {
  /**
   * The new `collapsed` value. Defaults to the opposite of the current value.
   */
  collapsed?: boolean | undefined
  /**
   * Whether an item can fold. Defaults to every `toggle` item that has content to hide.
   */
  isToggleable?: ((node: Plot) => boolean) | undefined
}

function isCollapsibleToggle(node: Plot): boolean {
  return (
    getListAttrs(node).kind === 'toggle' && node.content.length >= 2 && !isListNode(node.content[0])
  )
}

/**
 * Fold or unfold the closest list item that can fold.
 */
export function toggleCollapsed({
  collapsed,
  isToggleable = isCollapsibleToggle,
}: ToggleCollapsedOptions = {}): EditorCommand {
  return (state, dispatch) => {
    const list = state.sel.from.matchingParent((node) => isListNode(node) && isToggleable(node))
    if (!list) return false
    if (dispatch) {
      const transform = new ListTransform(state)
      transform.setListAttrs(list.before, {
        collapsed: collapsed ?? !getListAttrs(list.node).collapsed,
      })
      moveSelectionOutOfCollapsed(transform)
      dispatch(transform.toSpec())
    }
    return true
  }
}

/**
 * When the selection contains hidden content, expand it instead of deleting it,
 * so that the user sees what a second key press deletes. A select-all covers
 * the hidden content on purpose, so it is not protected.
 */
export const protectCollapsed: EditorCommand = (state, dispatch) => {
  if (isWholeDocSelected(state)) return false
  const { from, to } = state.selection
  const positions = new Set<number>()
  const visit = (parent: Plot, parentPosition: number, children: readonly Node[]) => {
    let position = parentPosition + 1
    for (const [index, child] of children.entries()) {
      const end = position + child.length
      if (end > from && position < to) {
        if (index >= 1 && isCollapsedListNode(parent)) positions.add(parentPosition)
        if (child.isPlot && !child.inlineContent) visit(child, position, child.content)
      }
      position = end
    }
  }
  visit(state.doc, -1, state.doc.content)
  if (positions.size === 0) return false
  if (dispatch) {
    const transform = new ListTransform(state)
    for (const position of positions) transform.setListAttrs(position, { collapsed: false })
    dispatch(transform.toSpec())
  }
  return true
}

/**
 * Keep the ends of a user selection out of hidden content. A forward motion
 * continues after the collapsed item, and other motions stop at the end of its
 * visible block.
 */
export function defineCollapsedSelectionGuard() {
  return Transaction.extender.of((transaction) => {
    if (!transaction.selection || transaction.docChanged) return null
    if (!transaction.isUserEvent('select')) return null
    const { newSelection, newDoc, startState } = transaction
    if (!(newSelection instanceof GardSelection.Text)) return null
    if (newSelection.from === 0 && newSelection.to === newDoc.length) return null

    const context: GardSelection.Context = { doc: newDoc, config: startState.config }
    const { head: oldHead } = startState.selection
    const moveOut = (position: number, forward: boolean): number => {
      const pos = newDoc.resolve(position)
      const depth = findHidingDepth(pos, 0)
      if (depth == null) return position
      if (forward) {
        const next = GardSelection.near(context, pos.parentAt(depth).after, 1, 1).head
        if (next > position && findHidingDepth(newDoc.resolve(next), 0) == null) return next
      }
      return GardSelection.near(context, getPosAtIndex(pos, 1, depth), -1, -1).head
    }

    const isPointer = transaction.isUserEvent('select.pointer')
    const { anchor, head } = newSelection
    const newHead = moveOut(head, !isPointer && head > oldHead)
    const newAnchor = newSelection.empty ? newHead : moveOut(anchor, false)
    if (newHead === head && newAnchor === anchor) return null
    return {
      selection: GardSelection.range(
        newAnchor,
        newHead,
        newHead === head ? newSelection.headSide : undefined,
        newSelection.goalColumn,
      ),
    }
  })
}
