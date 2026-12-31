import { ChangeSet, Plot, type Node, type Pos } from 'wordgard/doc'
import { GardSelection, type GardState, type Transaction } from 'wordgard/state'

import { normalizeListAttrs } from './builders.ts'
import type { MeowdownListAttrs } from './node-attrs.ts'
import { Blockquote, List } from './schema.ts'

export function isListNode(node: Node | null | undefined): node is Plot {
  return node != null && node.isPlot && node.type === List
}

export function getListAttrs(node: Plot): MeowdownListAttrs {
  return node.tag.param as MeowdownListAttrs
}

export function createListTag(attrs?: MeowdownListAttrs): Plot.Tag<MeowdownListAttrs> {
  return List.of(normalizeListAttrs(attrs))
}

/**
 * Whether `node` is a list item whose first child is also a list item. Such an
 * item has no marker: it only adds one level of indentation to its children.
 */
export function isHiddenWrapper(node: Node | null | undefined): boolean {
  return isListNode(node) && isListNode(node.content.at(0))
}

export function isCollapsedListNode(node: Node): boolean {
  return isListNode(node) && !!getListAttrs(node).collapsed
}

/**
 * Whether `node` holds any sequence of blocks: the document, a list item, or a
 * blockquote.
 */
export function isBlockContainer(node: Plot): boolean {
  return node.isDoc || node.type === List || node.type === Blockquote.type
}

/**
 * The index of the child of the ancestor at `depth` that holds `pos`.
 */
export function getIndexAt(pos: Pos, depth: number): number {
  return depth === pos.depth ? pos.index : pos.parentAt(depth + 1).index
}

/**
 * The depth of the deepest ancestor of `pos` that also contains `position`.
 */
export function getSharedDepth(pos: Pos, position: number): number {
  for (let depth = pos.depth; depth > 0; depth--) {
    const { start, end } = pos.parentAt(depth)
    if (start <= position && end >= position) return depth
  }
  return 0
}

/**
 * The position before the child with the given index in the ancestor at `depth`.
 */
export function getPosAtIndex(pos: Pos, index: number, depth: number): number {
  const { node, start } = pos.parentAt(depth)
  let result = start
  for (let i = 0; i < index; i++) result += node.content[i].length
  return result
}

/**
 * The boundary between two blocks that is closest to `pos`.
 */
export function findInsertPosition(pos: Pos): number | undefined {
  if (isBlockContainer(pos.parent.node)) return pos.pos
  for (let plot = pos.parent; plot.parent; plot = plot.parent) {
    if (isBlockContainer(plot.parent.node)) {
      return pos.pos <= (plot.start + plot.end) / 2 ? plot.before : plot.after
    }
  }
  return undefined
}

/**
 * A run of sibling blocks inside the ancestor of `from` and `to` at `depth`.
 */
export interface BlockRange {
  readonly from: Pos
  readonly to: Pos
  readonly depth: number
  readonly parent: Plot
  readonly start: number
  readonly end: number
  readonly startIndex: number
  readonly endIndex: number
}

export function createBlockRange(from: Pos, to: Pos, depth: number): BlockRange {
  const startIndex = getIndexAt(from, depth)
  const endIndex = getIndexAt(to, depth) + (depth === to.depth && !to.inText ? 0 : 1)
  return {
    from,
    to,
    depth,
    parent: from.parentAt(depth).node,
    start: depth === from.depth ? from.pos : from.parentAt(depth + 1).before,
    end: depth === to.depth ? to.pos : to.parentAt(depth + 1).after,
    startIndex,
    endIndex,
  }
}

/**
 * The deepest run of sibling blocks that covers both positions.
 */
export function findBlockRange(from: Pos, to: Pos): BlockRange | undefined {
  if (to.pos < from.pos) return findBlockRange(to, from)
  const skip = from.parent.node.inlineContent || from.pos === to.pos ? 1 : 0
  for (let depth = from.depth - skip; depth >= 0; depth--) {
    if (to.pos <= from.parentAt(depth).end) return createBlockRange(from, to, depth)
  }
  return undefined
}

export function isListsRange({ parent, startIndex, endIndex }: BlockRange): boolean {
  return parent.content.slice(startIndex, endIndex).every((node) => isListNode(node))
}

/**
 * The deepest run of sibling list items that covers both positions.
 */
export function findListsRange(from: Pos, to: Pos): BlockRange | undefined {
  if (to.pos < from.pos) return findListsRange(to, from)
  const range = findBlockRange(from, to)
  if (!range) return undefined
  for (let depth = range.depth; depth >= 0; depth--) {
    const candidate = createBlockRange(from, to, depth)
    if (isListsRange(candidate)) return candidate
  }
  return undefined
}

/**
 * A deeper range inside `range`, if any.
 */
export function zoomInRange(range: BlockRange): BlockRange | undefined {
  const { from, to, depth, start, end } = range
  const doc = from.doc
  const deeper = findBlockRange(
    from.pos > start ? from : doc.resolve(start + 1),
    to.pos < end ? to : doc.resolve(end - 1),
  )
  return deeper && deeper.depth > depth ? deeper : undefined
}

/**
 * Whether the selection covers the whole document, as after a select-all.
 */
export function isWholeDocSelected({
  doc,
  selection,
}: {
  doc: Plot.Doc
  selection: GardSelection
}): boolean {
  return (
    selection instanceof GardSelection.Text && selection.from === 0 && selection.to === doc.length
  )
}

/**
 * Map a selection and keep its direction, which `GardSelection.Text.map` drops.
 */
export function mapSelection(
  selection: GardSelection,
  changes: ChangeSet,
  context: GardSelection.Context,
): GardSelection {
  const mapped = selection.map(changes, context, 1)
  if (!(selection instanceof GardSelection.Text) || selection.anchor <= selection.head) {
    return mapped
  }
  return GardSelection.range(mapped.to, mapped.from, selection.headSide)
}

/**
 * Applies a sequence of changes to a document. The positions of each change
 * refer to the document that the change before it produced.
 */
export class ListTransform {
  doc: Plot.Doc
  selection: GardSelection
  readonly #state: GardState
  readonly #steps: ChangeSet[] = []
  #touched: number[] = []

  constructor(state: GardState) {
    this.#state = state
    this.doc = state.doc
    this.selection = state.selection
  }

  get from(): Pos {
    return this.doc.resolve(this.selection.from)
  }

  get to(): Pos {
    return this.doc.resolve(this.selection.to)
  }

  get changes(): ChangeSet {
    return this.#steps.reduce(
      (all, step) => all.compose(step),
      ChangeSet.empty(this.#state.doc.length),
    )
  }

  change(spec: ChangeSet.Spec): void {
    const step = ChangeSet.create(this.doc, spec)
    if (step.empty) return
    const wholeDoc = isWholeDocSelected(this)
    this.doc = step.apply(this.doc)
    this.selection = wholeDoc
      ? GardSelection.range(0, this.doc.length)
      : mapSelection(this.selection, step, this.#context)
    this.#steps.push(step)
    this.#touched = this.#touched.map((position) => step.mapPos(position, 1))
    step.iterChangedRanges((_fromA, _toA, fromB, toB) => {
      this.#touched.push(fromB, toB)
    })
  }

  get #context(): GardSelection.Context {
    return { doc: this.doc, config: this.#state.config }
  }

  /**
   * Track a position through the changes that come after this call.
   */
  track(position: number): () => number {
    const firstStep = this.#steps.length
    return () => {
      return this.#steps.slice(firstStep).reduce((pos, step) => step.mapPos(pos, 1), position)
    }
  }

  selectNear(position: number, bias: -1 | 1 = 1): void {
    this.selection = GardSelection.near(this.#context, position, bias, bias)
  }

  /**
   * Merge `attrs` into the list item at `position`.
   */
  setListAttrs(position: number, attrs: MeowdownListAttrs): void {
    const node = this.doc.nodeAt(position)
    if (!isListNode(node)) return
    const tag = createListTag({ ...getListAttrs(node), ...attrs })
    if (tag.eq(node.tag)) return
    const { selection } = this
    this.change({ from: position, to: position + 1, insert: [tag] })
    // The change replaces the opening token, which a node selection maps to.
    const updated = this.doc.nodeAt(position)
    if (selection instanceof GardSelection.Node && selection.from === position && updated) {
      this.selection = GardSelection.node(position, updated)
    }
  }

  wrap(from: number, to: number, attrs?: MeowdownListAttrs): void {
    this.change([
      { from, insert: [createListTag(attrs)] },
      { from: to, insert: [Plot.End] },
    ])
  }

  /**
   * Move a range out of its parent. The parent splits when it has other children.
   */
  lift({ parent, start, end, startIndex, endIndex, depth }: BlockRange): boolean {
    if (depth === 0 || !isBlockContainer(parent)) return false
    this.change([
      startIndex === 0 ? { from: start - 1, to: start } : { from: start, insert: [Plot.End] },
      endIndex === parent.content.length
        ? { from: end, to: end + 1 }
        : { from: end, insert: [parent.tag] },
    ])
    return true
  }

  /**
   * Repair the list structure around the changes: an indented block joins the
   * item before it, and an item never starts with a nested item that other
   * blocks follow.
   */
  fixLists(): void {
    for (const position of this.#findBoundaries(isJoinable)) {
      this.change({ from: position - 1, to: position + 1 })
    }
    for (const position of this.#findBoundaries(isSplittable)) {
      const { tag } = this.doc.resolve(position).parent
      this.change({ from: position, insert: [Plot.End, tag] })
    }
  }

  /**
   * The matching boundaries between siblings that touch the changes, last first.
   */
  #findBoundaries(
    predicate: (before: Node, after: Node, parent: Plot, index: number) => boolean,
  ): number[] {
    const visited = new Set<number>()
    const found: number[] = []
    const visit = (position: number) => {
      const pos = this.doc.resolve(position)
      for (let depth = pos.depth; depth >= 0; depth--) {
        const boundary = depth === pos.depth ? pos.pos : pos.parentAt(depth + 1).before
        if (visited.has(boundary)) break
        visited.add(boundary)
        const { node } = pos.parentAt(depth)
        const index = getIndexAt(pos, depth)
        const before = node.content.at(index - 1)
        const after = node.content.at(index)
        if (index > 0 && before && after && predicate(before, after, node, index)) {
          found.push(boundary)
        }
      }
    }
    for (const position of this.#touched) visit(position)
    return found.sort((x, y) => y - x)
  }

  toSpec(options?: Omit<Transaction.Spec, 'changes' | 'selection'>): Transaction.Spec {
    return { ...options, changes: this.changes, selection: this.selection }
  }
}

function isJoinable(before: Node, after: Node): boolean {
  return isListNode(before) && isHiddenWrapper(after)
}

function isSplittable(before: Node, after: Node, parent: Plot, index: number): boolean {
  return index === 1 && isListNode(parent) && isListNode(before) && !isListNode(after)
}
