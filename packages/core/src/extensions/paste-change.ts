import { ChangeSet, Plot, Slice, type Node, type Pos, type Token } from 'wordgard/doc'

import type { OpenSlice } from './clipboard-slice.ts'
import { Blockquote, CodeBlock, Heading, List } from './schema.ts'

// Pasting over all of its content keeps such a node around the new content.
function definesContext(type: Plot.Type): boolean {
  return type === Heading || type === Blockquote.type || type === CodeBlock || type.isolating
}

// Copied content brings such a node along when the target has room for it.
function definesContent(type: Plot.Type): boolean {
  return type === List || type === Heading || type === Blockquote.type || type === CodeBlock
}

function getAncestors(pos: Pos): Pos.Plot[] {
  const ancestors: Pos.Plot[] = []
  for (let plot: Pos.Plot | null = pos.parent; plot; plot = plot.parent) ancestors.unshift(plot)
  return ancestors
}

// The depths of the ancestors that the range covers completely.
function getCoveredDepths(from: Pos, to: Pos, starts: Pos.Plot[], ends: Pos.Plot[]): number[] {
  const depths: number[] = []
  for (let depth = Math.min(from.depth, to.depth); depth > 0; depth--) {
    const start = starts[depth]
    const end = ends[depth]
    if (
      start.start < from.pos - (from.depth - depth) ||
      end.end > to.pos + (to.depth - depth) ||
      start.type.isolating ||
      end.type.isolating
    ) {
      break
    }
    if (
      start.start === end.start ||
      (depth === from.depth &&
        depth === to.depth &&
        start.node.inlineContent &&
        end.node.inlineContent &&
        ends[depth - 1].start === start.start - 1)
    ) {
      depths.push(depth)
    }
  }
  return depths
}

interface PasteTarget {
  /**
   * The plot that receives the content.
   */
  readonly parent: Pos.Plot
  readonly from: number
  readonly to: number
}

/**
 * The ranges that the content can replace, in the order to try them. The first
 * one replaces the most ancestors that the range covers completely.
 */
function getPasteTargets(from: Pos, to: Pos): PasteTarget[] {
  const starts = getAncestors(from)
  const ends = getAncestors(to)
  const openTargets: PasteTarget[] = []
  const coveredTargets = new Map<number, PasteTarget>(
    getCoveredDepths(from, to, starts, ends).map((depth) => {
      const target = {
        parent: starts[depth - 1],
        from: starts[depth].before,
        to: ends[depth].after,
      }
      return [depth, target]
    }),
  )
  const caretTarget: PasteTarget = { parent: from.parent, from: from.pos, to: to.pos }
  let preferredTarget = caretTarget
  let atStart = true
  for (let depth = from.depth; depth > 0; depth--) {
    if (definesContext(starts[depth].type)) break
    const target = coveredTargets.get(depth)
    atStart &&= starts[depth].start === from.pos - (from.depth - depth)
    if (target) {
      preferredTarget = target
    } else if (atStart) {
      openTargets.unshift({ parent: starts[depth - 1], from: starts[depth].before, to: to.pos })
    }
  }
  const targets = [caretTarget, ...openTargets, ...coveredTargets.values()]
  const preferredIndex = targets.indexOf(preferredTarget)
  return [...targets.slice(preferredIndex), ...targets.slice(0, preferredIndex)]
}

// The first node at every open depth, from the outermost node inwards.
function getLeftNodes({ content, openStart }: OpenSlice): Array<Node | undefined> {
  const nodes: Array<Node | undefined> = []
  let siblings = content
  for (let depth = 0; depth <= openStart; depth++) {
    const node = siblings.at(0)
    nodes.push(node)
    siblings = node?.isPlot ? node.content : []
  }
  return nodes
}

/**
 * The depth of the outermost left node to keep, so that the content brings its
 * defining nodes along unless `parent` already is such a node.
 */
function getPreferredDepth(
  leftNodes: ReadonlyArray<Node | undefined>,
  openStart: number,
  parent: Plot,
): number {
  let preferredDepth = openStart
  for (let depth = openStart - 1; depth >= 0; depth--) {
    const node = leftNodes[depth]
    if (!node?.isPlot) break
    const defines = definesContent(node.type)
    if (defines && !node.tag.eq(parent.tag)) preferredDepth = depth
    else if (defines || !node.isTextblock) break
  }
  return preferredDepth
}

function pushOpenEnd(tokens: Token[], nodes: readonly Node[], openEnd: number): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (i === nodes.length - 1 && openEnd > 0 && node.isPlot) {
      tokens.push(node.tag)
      pushOpenEnd(tokens, node.content, openEnd - 1)
    } else {
      tokens.push(node)
    }
  }
}

/**
 * The tokens of the slice without its outer `depth` levels. What follows the
 * first node of a removed level moves up, so that it lands in the innermost
 * block around the target. A target block of the same type as a removed node
 * ends with that node, so a list item is followed by a sibling item.
 */
function createTokens(
  { content, openStart, openEnd }: OpenSlice,
  depth: number,
  target: Pos.Plot,
): Token[] {
  const levels: Array<{ type: Plot.Type | undefined; following: readonly Node[] }> = []
  let siblings = content
  for (let level = 0; level < depth; level++) {
    const node = siblings.at(0)
    levels.unshift({ type: node?.isPlot ? node.type : undefined, following: siblings.slice(1) })
    siblings = node?.isPlot ? node.content : []
  }
  const tokens: Token[] = []
  const lastLevel = levels.findLastIndex(({ following }) => following.length > 0)
  const startsInline = depth > 0 && depth === openStart && !!siblings.at(0)?.isInline
  pushOpenEnd(tokens, siblings, lastLevel < 0 ? openEnd - depth : 0)
  if (startsInline && (lastLevel >= 0 || openEnd < depth)) tokens.push(Plot.End)
  let block: Pos.Plot | null = target.node.inlineContent ? target.parent : target
  for (let i = 0; i <= lastLevel; i++) {
    const { type, following } = levels[i]
    if (block?.parent && block.type === type) {
      tokens.push(Plot.End)
      block = block.parent
    }
    pushOpenEnd(tokens, following, i === lastLevel ? openEnd - (depth - 1 - i) : 0)
  }
  return tokens
}

function findInsertPoint(doc: Plot.Doc, position: number, node: Node): number {
  const pos = doc.resolve(position)
  if (pos.parent.node.contentLength === 0) return position
  const canContain = (plot: Pos.Plot) => doc.schema.canContain(plot.type, node.type)
  if (canContain(pos.parent)) return position
  for (const side of ['before', 'after'] as const) {
    let plot = pos.parent
    let boundary = position
    while (plot.parent && boundary === (side === 'before' ? plot.start : plot.end)) {
      boundary = plot[side]
      plot = plot.parent
      if (canContain(plot)) return boundary
    }
  }
  return position
}

/**
 * Whether the open end of the slice is inside a textblock, so that the caret
 * stays in the pasted text.
 */
export function endsInTextblock({ content, openEnd }: OpenSlice): boolean {
  let siblings = content
  for (let depth = openEnd; depth > 0; depth--) {
    const node = siblings.at(-1)
    if (!node?.isPlot) return false
    if (node.isTextblock) return true
    siblings = node.content
  }
  return false
}

/**
 * Replace a range with pasted or dropped content, with the result that
 * ProseMirror gives. Based on `replaceRange` and `replaceRangeWith`:
 * https://code.haverbeke.berlin/prosemirror/prosemirror-transform/src/tag/1.10.4/src/replace.ts
 */
export function createPasteChange(
  doc: Plot.Doc,
  from: number,
  to: number,
  slice: OpenSlice,
): ChangeSet {
  const { content, openStart, openEnd } = slice
  if (content.length === 0) return ChangeSet.create(doc, { from, to, fit: [] })

  const replace = (start: number, end: number, depth: number, target: Pos.Plot): ChangeSet => {
    const fit = Slice.of(createTokens(slice, depth, target))
    return ChangeSet.create(doc, { from: start, to: end, fit })
  }

  const isClosed = openStart === 0 && openEnd === 0
  if (isClosed && content.length === 1 && content[0].isBlock && from === to) {
    from = to = findInsertPoint(doc, from, content[0])
  }
  const start = doc.resolve(from)
  const end = doc.resolve(to)
  const canInsert = (plot: Pos.Plot, node: Node) => doc.schema.canContain(plot.type, node.type)

  if (isClosed && start.parent.start === end.parent.start && canInsert(start.parent, content[0])) {
    return replace(from, to, 0, start.parent)
  }

  const targets = getPasteTargets(start, end)
  const leftNodes = getLeftNodes(slice)
  const preferredDepth = getPreferredDepth(leftNodes, openStart, targets[0].parent.node)
  for (let j = openStart; j >= 0; j--) {
    const depth = (j + preferredDepth + 1) % (openStart + 1)
    const node = leftNodes[depth]
    if (!node) continue
    for (const target of targets) {
      if (canInsert(target.parent, node)) {
        return replace(target.from, target.to, depth, target.parent)
      }
    }
  }
  return replace(from, to, openStart, start.parent)
}
