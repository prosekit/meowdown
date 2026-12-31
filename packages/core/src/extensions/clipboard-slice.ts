import { Leaf, Plot, Slice, type Node, type Token } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'
import { CellSelection } from 'wordgard/table'

import { getChunksAround } from './inline-query.ts'
import type { MarkChunk } from './mark-chunk.ts'
import { Paragraph, Table } from './schema.ts'

/**
 * A part of a document as a list of complete nodes. The open depths count how
 * many nodes on each side are cut, from the outermost node inwards.
 */
export interface OpenSlice {
  readonly content: readonly Node[]
  readonly openStart: number
  readonly openEnd: number
}

/**
 * Finds the inline mark chunks of a textblock in a slice. The offsets count
 * from the start of the textblock content.
 */
export type ChunkSource = (textblock: Plot) => readonly MarkChunk[]

export interface MarkedSlice extends OpenSlice {
  readonly getChunks: ChunkSource
}

export const EMPTY_SLICE: OpenSlice = { content: [], openStart: 0, openEnd: 0 }

function clipChunks(chunks: readonly MarkChunk[], from: number, to: number): MarkChunk[] {
  const clipped: MarkChunk[] = []
  for (const [chunkFrom, chunkTo, marks] of chunks) {
    const start = Math.max(chunkFrom, from)
    const end = Math.min(chunkTo, to)
    if (start < end) clipped.push([start - from, end - from, marks])
  }
  return clipped
}

function createChunkSource(chunks: ReadonlyMap<Plot, readonly MarkChunk[]>): ChunkSource {
  return (textblock) => chunks.get(textblock) ?? []
}

/**
 * Cut the range out of the document, with every ancestor up to the document.
 */
export function sliceRange(state: GardState, from: number, to: number): MarkedSlice {
  const chunks = new Map<Plot, readonly MarkChunk[]>()

  const cutChildren = (parent: Plot, start: number): Node[] => {
    const content: Node[] = []
    let position = start
    for (const child of parent.content) {
      const before = position
      position += child.length
      if (position <= from) continue
      if (before >= to) break
      content.push(cutNode(child, before))
    }
    return content
  }

  const cutNode = (node: Node, before: number): Node => {
    if (node.isLeaf) {
      if (!node.isText) return node
      const text = node.param as string
      return Leaf.text(text.slice(Math.max(0, from - before), to - before))
    }
    const start = before + 1
    const end = start + node.contentLength
    const complete = from <= before && to >= before + node.length
    if (!node.isTextblock) {
      const content = cutChildren(node, start)
      return complete ? node : node.tag.create(content)
    }
    const textblock = complete ? node : node.tag.create(cutChildren(node, start))
    const marked = getChunksAround(state, start)?.chunks ?? []
    chunks.set(
      textblock,
      complete
        ? marked
        : clipChunks(marked, Math.max(from, start) - start, Math.min(to, end) - start),
    )
    return textblock
  }

  return {
    content: cutChildren(state.doc, 0),
    openStart: state.doc.resolve(from).depth,
    openEnd: state.doc.resolve(to).depth,
    getChunks: createChunkSource(chunks),
  }
}

function sliceCells(state: GardState, selection: CellSelection): MarkedSlice {
  const chunks = new Map<Plot, readonly MarkChunk[]>()
  for (const { from } of selection.ranges) {
    const cell = state.doc.resolve(from).textblockParent
    if (cell) chunks.set(cell.node, getChunksAround(state, from)?.chunks ?? [])
  }
  const { content } = selection.toSlice(state.doc)
  const rows = content.filter((token) => token instanceof Plot)
  const table = state.doc.resolve(selection.anchorCell).parent.parent?.node
  const coversTable =
    table?.type === Table.type &&
    table.content.length === rows.length &&
    rows.every((row, i) => row.eq(table.content[i]))
  return {
    content: table && coversTable ? [table] : rows,
    openStart: 1,
    openEnd: 1,
    getChunks: createChunkSource(chunks),
  }
}

/**
 * Cut the selected content out of the document.
 */
export function sliceSelection(state: GardState): MarkedSlice {
  const { selection } = state
  if (selection instanceof CellSelection) return sliceCells(state, selection)
  const slice = sliceRange(state, selection.from, selection.to)
  if (selection instanceof GardSelection.Node) {
    return { ...slice, content: [selection.node], openStart: 0, openEnd: 0 }
  }
  return slice
}

function getOpenDepth(content: readonly Node[], side: 'start' | 'end'): number {
  let depth = 0
  let node = side === 'start' ? content.at(0) : content.at(-1)
  while (node?.isPlot) {
    depth++
    if (node.isTextblock) break
    node = (side === 'start' ? node.firstChild : node.lastChild) ?? undefined
  }
  return depth
}

/**
 * Limit the open depths to the nodes that the content has.
 */
export function createOpenSlice(
  content: readonly Node[],
  openStart: number,
  openEnd: number,
): OpenSlice {
  return {
    content,
    openStart: Math.min(openStart, getOpenDepth(content, 'start')),
    openEnd: Math.min(openEnd, getOpenDepth(content, 'end')),
  }
}

/**
 * Convert to the token form that Wordgard inserts.
 */
export function toWordgardSlice({ content, openStart, openEnd }: OpenSlice): Slice {
  const tokens: Token[] = []
  const context: Plot.Tag[] = []
  const emit = (nodes: readonly Node[], startDepth: number, endDepth: number): void => {
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      const startOpen = i === 0 && startDepth > 0
      const endOpen = i === nodes.length - 1 && endDepth > 0
      if (node.isLeaf || (!startOpen && !endOpen)) {
        tokens.push(node)
        continue
      }
      if (!startOpen) tokens.push(node.tag)
      emit(node.content, startOpen ? startDepth - 1 : 0, endOpen ? endDepth - 1 : 0)
      if (!endOpen) tokens.push(Plot.End)
      if (startOpen) context.push(node.tag)
    }
  }
  emit(content, openStart, openEnd)
  return Slice.of(tokens, context)
}

/**
 * Convert from the token form that paste and drop handlers get.
 */
export function fromWordgardSlice(slice: Slice): OpenSlice {
  const { context } = slice
  let openStart = 0
  // The nodes around the current token that opened in the slice.
  const parents: Array<{ tag: Plot.Tag; siblings: Node[] }> = []
  let nodes: Node[] = []
  for (const token of slice.content) {
    if (token instanceof Plot || token instanceof Leaf) {
      nodes.push(token)
    } else if (token instanceof Plot.Tag) {
      parents.push({ tag: token, siblings: nodes })
      nodes = []
    } else {
      const parent = parents.pop()
      if (parent) {
        nodes = [...parent.siblings, parent.tag.create(nodes)]
      } else {
        nodes = [(context.at(openStart) ?? Paragraph).create(nodes)]
        openStart++
      }
    }
  }
  let openEnd = parents.length
  for (const { tag, siblings } of parents.toReversed()) nodes = [...siblings, tag.create(nodes)]
  if (nodes.length > 0) {
    for (const tag of context.slice(openStart)) {
      nodes = [tag.create(nodes)]
      openStart++
      openEnd++
    }
  }
  if (openStart === 0 && nodes.at(0)?.isInline) {
    nodes = [Paragraph.create(nodes)]
    openStart = 1
    openEnd++
  }
  return createOpenSlice(nodes, openStart, openEnd)
}

/**
 * The text of the nodes, with `separator` between textblocks.
 */
export function getNodesText(nodes: readonly Node[], separator: string): string {
  return Slice.of(nodes).textContent({ blockSeparator: separator })
}
