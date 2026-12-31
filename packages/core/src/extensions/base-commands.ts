import {
  clearNonFitting,
  doUnwrapBlock,
  selectAll as wordgardSelectAll,
  selectedTextblocks,
  wrapBlock,
} from 'wordgard/command'
import type { ChangeSet, Node, Plot, Pos } from 'wordgard/doc'
import { redo as wordgardRedo, undo as wordgardUndo } from 'wordgard/history'
import { GardSelection, type GardState } from 'wordgard/state'

import { fromWordgardCommand, type EditorCommand } from '../editor/command.ts'

import { getNodeBuilders, normalizeListAttrs, textToLeaves } from './builders.ts'
import { replaceCrossBlockSelection } from './list-delete.ts'
import type {
  MeowdownCodeBlockAttrs,
  MeowdownHeadingAttrs,
  MeowdownHorizontalRuleAttrs,
  MeowdownHTMLCommentAttrs,
  MeowdownListAttrs,
} from './node-attrs.ts'
import {
  Blockquote,
  CodeBlock,
  Heading,
  HorizontalRule,
  HTMLComment,
  List,
  Paragraph,
} from './schema.ts'

interface BlockAttrs {
  paragraph: Record<string, never>
  heading: Partial<MeowdownHeadingAttrs>
  blockquote: Record<string, never>
  list: MeowdownListAttrs
  codeBlock: Partial<MeowdownCodeBlockAttrs>
  horizontalRule: MeowdownHorizontalRuleAttrs
  htmlComment: Partial<MeowdownHTMLCommentAttrs>
}

type BlockName = keyof BlockAttrs

/**
 * A block type by name, with its attributes.
 */
export type BlockSpec = {
  [Name in BlockName]: { type: Name; attrs?: BlockAttrs[Name] | null | undefined }
}[BlockName]

/**
 * A block that holds other content, by name, with its attributes.
 */
export type PlotSpec = Exclude<BlockSpec, { type: 'horizontalRule' | 'htmlComment' }>

function createPlotTag(spec: PlotSpec): Plot.Tag {
  switch (spec.type) {
    case 'paragraph':
      return Paragraph
    case 'blockquote':
      return Blockquote
    case 'heading':
      return getNodeBuilders().heading({ ...spec.attrs }).tag
    case 'list':
      return List.of(normalizeListAttrs(spec.attrs ?? undefined))
    case 'codeBlock':
      return getNodeBuilders().codeBlock({ ...spec.attrs }).tag
  }
}

function createBlock(spec: BlockSpec): Node {
  switch (spec.type) {
    case 'horizontalRule':
      return getNodeBuilders().horizontalRule({ ...spec.attrs })
    case 'htmlComment':
      return HTMLComment.of({ content: spec.attrs?.content ?? '' })
    default: {
      const tag = createPlotTag(spec)
      return tag.create(tag.isTextblock ? [] : [Paragraph.create()])
    }
  }
}

function getBlockType(name: BlockName): Node.Type {
  switch (name) {
    case 'paragraph':
      return Paragraph.type
    case 'blockquote':
      return Blockquote.type
    case 'heading':
      return Heading
    case 'list':
      return List
    case 'codeBlock':
      return CodeBlock
    case 'horizontalRule':
      return HorizontalRule
    case 'htmlComment':
      return HTMLComment
  }
}

function hasAttrs(node: Node, attrs: object | null | undefined): boolean {
  if (!attrs) return true
  const current = (node.tag.param ?? {}) as Record<string, unknown>
  return Object.entries(attrs).every(([name, value]) => current[name] === value)
}

function findAncestor(pos: Pos, predicate: (plot: Pos.Plot) => boolean): Pos.Plot | undefined {
  for (let plot: Pos.Plot | null = pos.parent; plot; plot = plot.parent) {
    if (predicate(plot)) return plot
  }
  return undefined
}

function isBlockActive(state: GardState, { type, attrs }: BlockSpec): boolean {
  const blockType = getBlockType(type)
  const { selection } = state
  if (
    selection instanceof GardSelection.Node &&
    selection.node.type === blockType &&
    hasAttrs(selection.node, attrs)
  ) {
    return true
  }
  const found = findAncestor(state.sel.from, ({ node }) => {
    return node.type === blockType && hasAttrs(node, attrs)
  })
  return found != null
}

export interface InsertTextOptions {
  text: string
  /**
   * The start of the range to replace. Defaults to the selection.
   */
  from?: number | undefined
  /**
   * The end of the range to replace. Defaults to `from`.
   */
  to?: number | undefined
}

/**
 * Insert `text` in place of the selection, or of the given range.
 */
export function insertText({ text, from, to }: InsertTextOptions): EditorCommand {
  return (state, dispatch) => {
    if (!text) return true
    const { selection } = state
    const content = textToLeaves(text)
    const start = from ?? selection.from
    const end = from == null ? selection.to : (to ?? from)
    dispatch?.({
      changes:
        from == null ? selection.replaceWith(content) : { from: start, to: end, fit: content },
      selection: (context, changes) => {
        if (from != null && selection.empty) return null
        return GardSelection.near(
          context,
          changes.mapPos(from == null ? end : selection.to, 1),
          -1,
          -1,
        )
      },
      ...(from == null ? replaceCrossBlockSelection(state, content) : undefined),
      userEvent: 'input',
    })
    return true
  }
}

export type InsertNodeOptions = (BlockSpec | { node: Node }) & {
  /**
   * The position to insert the node at. Defaults to the selection anchor.
   */
  pos?: number | undefined
}

/**
 * The position nearest to `pos` where `node` fits without a split.
 */
export function findInsertPosition(pos: Pos, node: Node): number | undefined {
  const { schema } = pos.doc
  if (schema.canContain(pos.parent.type, node.type)) return pos.pos
  for (let plot = pos.parent; plot.parent; plot = plot.parent) {
    if (!schema.canContain(plot.parent.type, node.type)) continue
    return pos.pos <= (plot.start + plot.end) / 2 ? plot.before : plot.after
  }
  return undefined
}

/**
 * Insert a node at the selection, or at the given position.
 */
export function insertNode(options: InsertNodeOptions): EditorCommand {
  return (state, dispatch) => {
    const node = 'node' in options ? options.node : createBlock(options)
    const position = findInsertPosition(
      state.doc.resolve(options.pos ?? state.selection.anchor),
      node,
    )
    if (position == null) return false
    dispatch?.({
      changes: { from: position, insert: [node] },
      selection: (context) => GardSelection.near(context, position + node.length, 1, 1),
      userEvent: 'insert',
    })
    return true
  }
}

export interface RemoveNodeOptions {
  type: BlockName
  /**
   * The position to search upward from. Defaults to the selection anchor.
   */
  pos?: number | undefined
}

/**
 * Remove the nearest ancestor of the given type.
 */
export function removeNode({ type, pos }: RemoveNodeOptions): EditorCommand {
  return (state, dispatch) => {
    const blockType = getBlockType(type)
    const start = state.doc.resolve(pos ?? state.selection.anchor)
    const found = findAncestor(start, (plot) => plot.type === blockType)
    if (!found) return false
    dispatch?.({ changes: { from: found.before, to: found.after, fit: [] }, userEvent: 'delete' })
    return true
  }
}

/**
 * Wrap the selected blocks.
 */
export function wrap(spec: PlotSpec): EditorCommand {
  return (state, dispatch) => {
    const transaction = wrapBlock({ state }, createPlotTag(spec))
    if (!transaction) return false
    dispatch?.(transaction)
    return true
  }
}

/**
 * Lift the selected blocks out of their innermost blockquotes and list items. A
 * list item comes apart as a whole. A blockquote keeps its other blocks.
 */
export const liftSelection: EditorCommand = (state, dispatch) => {
  const { from, to } = state.selection
  const targets: Pos.Plot[] = []
  for (const block of selectedTextblocks(state)) {
    const { parent } = block
    if (!parent || (parent.type !== List && parent.type !== Blockquote.type)) continue
    if (targets.some((target) => parent.before < target.after && target.before < parent.after)) {
      continue
    }
    targets.push(parent)
  }
  if (targets.length === 0) return false
  dispatch?.({
    changes: {
      merge: targets.map((target) => {
        return target.type === List ? doUnwrapBlock(target) : doUnwrapBlock(target, from, to)
      }),
    },
    scrollIntoView: true,
    userEvent: 'unwrap',
  })
  return true
}

/**
 * Lift the selection when it is inside a block of the given type. Otherwise wrap it.
 */
export function toggleWrap(spec: PlotSpec): EditorCommand {
  return (state, dispatch, view) => {
    const command = isBlockActive(state, spec) ? liftSelection : wrap(spec)
    return command(state, dispatch, view)
  }
}

export type SetBlockTypeOptions = PlotSpec & {
  /**
   * The start of the range to change. Defaults to the selection start.
   */
  from?: number | undefined
  /**
   * The end of the range to change. Defaults to the selection end.
   */
  to?: number | undefined
}

/**
 * Change every textblock in the selection, or in the given range.
 */
export function setBlockType({ from, to, ...spec }: SetBlockTypeOptions): EditorCommand {
  return (state, dispatch) => {
    const tag = createPlotTag(spec)
    if (!tag.isTextblock) return false
    const { doc, schema } = state
    const start = from ?? state.selection.from
    const end = Math.max(start, to ?? state.selection.to)
    const changes: ChangeSet.Change[] = []
    let isApplicable = false
    doc.iterate(start, end, (node, position) => {
      if (!node.isPlot || !node.isTextblock) return true
      // Attributes apply again to a block that already has them.
      if (spec.attrs && node.type === tag.type) isApplicable = true
      const block = doc.resolveNode(position) as Pos.Plot
      if (!node.tag.eq(tag) && block.parent && schema.canContain(block.parent.type, tag.type)) {
        changes.push(
          { from: position, to: position + 1, insert: [tag] },
          ...clearNonFitting(schema, block, tag.type),
        )
        isApplicable = true
      }
      return false
    })
    if (!isApplicable) return false
    dispatch?.({ changes, scrollIntoView: true, userEvent: 'settype' })
    return true
  }
}

/**
 * Change every textblock in the selection to a paragraph.
 */
export function unsetBlockType(options?: {
  from?: number | undefined
  to?: number | undefined
}): EditorCommand {
  return setBlockType({ type: 'paragraph', ...options })
}

/**
 * Change the selected textblocks to the given type, or back to paragraphs.
 */
export function toggleNode(spec: PlotSpec): EditorCommand {
  return (state, dispatch, view) => {
    const command = isBlockActive(state, spec) ? unsetBlockType() : setBlockType(spec)
    return command(state, dispatch, view)
  }
}

function changeNodeAttrs(position: number, node: Node, attrs: object): ChangeSet.Change {
  const type = node.type as Node.Type<object>
  const tag = type.of({ ...(node.tag.param as object), ...attrs }, node.tag.marks)
  return { from: position, to: position + 1, insert: [tag] }
}

type AttrsSpec = {
  [Name in 'heading' | 'list' | 'codeBlock' | 'horizontalRule' | 'htmlComment']: {
    type: Name
    attrs: BlockAttrs[Name]
  }
}['heading' | 'list' | 'codeBlock' | 'horizontalRule' | 'htmlComment']

export type SetNodeAttrsOptions = AttrsSpec & {
  /**
   * The position of the node. Defaults to the nearest ancestor of the selection anchor.
   */
  pos?: number | undefined
}

/**
 * Update attributes of one node.
 */
export function setNodeAttrs({ type, attrs, pos }: SetNodeAttrsOptions): EditorCommand {
  return (state, dispatch) => {
    const blockType = getBlockType(type)
    const { doc, sel } = state
    const position = pos ?? findAncestor(sel.anchor, (plot) => plot.type === blockType)?.before
    if (position == null) return false
    const node = doc.resolve(position).nodeAfter
    if (!node || node.type !== blockType) return false
    dispatch?.({ changes: changeNodeAttrs(position, node, attrs) })
    return true
  }
}

export type SetNodeAttrsBetweenOptions = AttrsSpec & {
  from?: number | undefined
  to?: number | undefined
}

/**
 * Update attributes of every matching node in the selection, or in the given range.
 */
export function setNodeAttrsBetween(options: SetNodeAttrsBetweenOptions): EditorCommand {
  return (state, dispatch) => {
    const blockType = getBlockType(options.type)
    const from = options.from ?? state.selection.from
    const to = options.to ?? state.selection.to
    if (from > to) return false
    const changes: ChangeSet.Change[] = []
    state.doc.iterate(from, to, (node, position) => {
      if (node.type === blockType) changes.push(changeNodeAttrs(position, node, options.attrs))
    })
    if (changes.length === 0) return false
    dispatch?.({ changes })
    return true
  }
}

/**
 * Insert an empty paragraph after the selected block, or at the given position.
 */
export function insertDefaultBlock(options?: { pos?: number | undefined }): EditorCommand {
  return (state, dispatch) => {
    const pos = options?.pos == null ? state.sel.to : state.doc.resolve(options.pos)
    const block = pos.textblockParent
    const parent = block ? block.parent : pos.parent
    if (!parent || !state.schema.canContain(parent.type, Paragraph.type)) return false
    const position = block ? block.after : pos.pos
    dispatch?.({
      changes: { from: position, insert: [Paragraph.create()] },
      selection: GardSelection.cursor(position + 1),
      scrollIntoView: true,
      userEvent: 'insert',
    })
    return true
  }
}

/**
 * Expand the text selection to cover the textblocks it touches.
 */
export function selectBlock(): EditorCommand {
  return (state, dispatch) => {
    const { selection, sel } = state
    if (!(selection instanceof GardSelection.Text)) return false
    const from = sel.from.textblockParent?.start
    const to = sel.to.textblockParent?.end
    if (from == null || to == null) return false
    if (selection.from <= from && selection.to >= to) return false
    dispatch?.({ selection: GardSelection.range(from, to), userEvent: 'select' })
    return true
  }
}

/**
 * Select the whole document.
 */
export function selectAll(): EditorCommand {
  return fromWordgardCommand(wordgardSelectAll)
}

export function undo(): EditorCommand {
  return fromWordgardCommand(wordgardUndo)
}

export function redo(): EditorCommand {
  return fromWordgardCommand(wordgardRedo)
}
