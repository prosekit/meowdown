import { selectAll, type Command } from 'wordgard/command'
import type { Node, Plot, Schema } from 'wordgard/doc'
import { redo, undo } from 'wordgard/history'
import { GardSelection, Transaction, type GardState } from 'wordgard/state'

import { createEditor, type MeowdownEditor } from '../editor.ts'
import { toggleBlockquote, wrapInBlockquote } from '../extensions/blockquote.ts'
import { setCodeBlock, toggleCodeBlock } from '../extensions/code-block.ts'
import {
  deleteBlock,
  insertMarkdown,
  insertTrigger,
  scrollIntoView,
  selectText,
  turnIntoText,
} from '../extensions/commands.ts'
import { defineEditorExtension, type EditorExtensionOptions } from '../extensions/extension.ts'
import { setSearchQuery } from '../extensions/find.ts'
import { setHeading, toggleHeading } from '../extensions/heading.ts'
import {
  toggleBold,
  toggleCode,
  toggleHighlight,
  toggleItalic,
  toggleStrike,
} from '../extensions/inline-toggle-commands.ts'
import { insertLink, removeLink, updateLink } from '../extensions/link-commands.ts'
import {
  cycleBulletOrderedList,
  cycleCheckableList,
  dedentList,
  indentList,
  toggleCollapsed,
  toggleList,
  toggleTaskChecked,
  unwrapList,
  wrapInCircleTask,
  wrapInList,
  wrapInSquareTask,
} from '../extensions/list.ts'
import { setParagraph } from '../extensions/paragraph.ts'
import {
  acceptPendingReplacement,
  appendPendingReplacementText,
  discardPendingReplacement,
  startPendingReplacement,
} from '../extensions/pending-replacement.ts'
import { getMarkBuilders } from '../extensions/schema.ts'
import { insertSoftBreak } from '../extensions/soft-break.ts'
import { setTableColumnAlign } from '../extensions/table-column-align.ts'
import {
  addTableColumnAfter,
  addTableColumnBefore,
  addTableRowAfter,
  addTableRowBefore,
  clearTableCells,
  deleteTable,
  deleteTableColumn,
  deleteTableRow,
  insertTable,
} from '../extensions/table.ts'
import {
  Cell,
  DEFAULT_LIST_PARAM,
  getMeowdownSchema,
  HeaderCell,
  MeowdownBlockquote,
  MeowdownCodeBlock,
  MeowdownFrontmatter,
  MeowdownHeading,
  MeowdownHorizontalRule,
  MeowdownHTMLComment,
  MeowdownList,
  MeowdownParagraph,
  Table,
  TableCellAlign,
  TableRow,
  textToInlineLeaves,
  type CodeBlockFenceStyle,
  type Frontmatter,
  type ListKind,
  type ListMarker,
  type TableColumnAlign,
  type TaskMarker,
} from '../schema/index.ts'

import { getSelectionSnapshot } from './selection-snapshot.ts'

export type DocTags = { a?: number; b?: number }

const nodeTags = new WeakMap<Node, DocTags>()

export function getNodeTags(node: Node): DocTags | undefined {
  return nodeTags.get(node)
}

type ChildInput = string | Node

const TAG_RE = /<([ab])>/g

function collectChildren(children: readonly ChildInput[]): { nodes: Node[]; tags: DocTags } {
  const nodes: Node[] = []
  const tags: DocTags = {}
  let pos = 0

  for (const child of children) {
    if (typeof child === 'string') {
      let clean = ''
      let lastIndex = 0
      TAG_RE.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = TAG_RE.exec(child)) !== null) {
        clean += child.slice(lastIndex, match.index)
        const tag = match[1] as 'a' | 'b'
        tags[tag] = pos + clean.length
        lastIndex = match.index + match[0].length
      }
      clean += child.slice(lastIndex)
      if (clean.length > 0) {
        const leaves = textToInlineLeaves(clean)
        for (const leaf of leaves) {
          nodes.push(leaf)
          pos += leaf.length
        }
      }
    } else {
      const childTags = nodeTags.get(child)
      if (childTags) {
        const offset = pos + (child.isPlot ? 1 : 0)
        if (childTags.a != null) tags.a = offset + childTags.a
        if (childTags.b != null) tags.b = offset + childTags.b
      }
      nodes.push(child)
      pos += child.length
    }
  }

  return { nodes, tags }
}

function attachTags<T extends Node>(node: T, tags: DocTags): T {
  if (tags.a != null || tags.b != null) {
    nodeTags.set(node, tags)
  }
  return node
}

export interface NodeBuilders {
  doc: (
    attrsOrFirst?: { frontmatter?: Frontmatter; frontmatterTight?: boolean } | ChildInput,
    ...rest: ChildInput[]
  ) => Plot.Doc
  paragraph: (...children: ChildInput[]) => Plot
  heading: (
    attrsOrFirst?:
      | { level?: number; setextUnderline?: number | null; closingHashes?: number | null }
      | ChildInput,
    ...rest: ChildInput[]
  ) => Plot
  blockquote: (...children: ChildInput[]) => Plot
  list: (
    attrsOrFirst?:
      | {
          kind?: ListKind
          order?: number | null
          checked?: boolean
          collapsed?: boolean
          marker?: ListMarker
          taskMarker?: TaskMarker
          markerGap?: number
        }
      | ChildInput,
    ...rest: ChildInput[]
  ) => Plot
  codeBlock: (
    attrsOrFirst?:
      | { language?: string; fenceStyle?: CodeBlockFenceStyle | null; fenceLength?: number | null }
      | ChildInput,
    ...rest: ChildInput[]
  ) => Plot
  horizontalRule: (attrs?: { marker?: string | null }) => Node
  htmlComment: (attrs?: { content?: string }) => Node
  table: (...rows: ChildInput[]) => Plot
  tableRow: (...cells: ChildInput[]) => Plot
  tableCell: (
    attrsOrFirst?: { align?: TableColumnAlign | null } | ChildInput,
    ...rest: ChildInput[]
  ) => Plot
  tableHeaderCell: (
    attrsOrFirst?: { align?: TableColumnAlign | null } | ChildInput,
    ...rest: ChildInput[]
  ) => Plot
}

function isPlainAttrs(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !('isPlot' in value) && !('isLeaf' in value)
}

export function createNodeBuilders(schema: Schema = getMeowdownSchema()): NodeBuilders {
  return {
    doc(attrsOrFirst, ...rest) {
      if (isPlainAttrs(attrsOrFirst)) {
        const { nodes, tags } = collectChildren(rest)
        const fm = attrsOrFirst.frontmatter as Frontmatter | undefined
        if (fm != null) {
          nodes.unshift(
            MeowdownFrontmatter.of({
              frontmatter: fm,
              frontmatterTight: !!attrsOrFirst.frontmatterTight,
            }),
          )
          if (tags.a != null) tags.a += 1
          if (tags.b != null) tags.b += 1
        }
        return attachTags(schema.doc(nodes), tags)
      }
      const items = attrsOrFirst != null ? [attrsOrFirst, ...rest] : rest
      const { nodes, tags } = collectChildren(items)
      return attachTags(schema.doc(nodes), tags)
    },
    paragraph(...children) {
      const { nodes, tags } = collectChildren(children)
      return attachTags(MeowdownParagraph.create(nodes), tags)
    },
    heading(attrsOrFirst, ...rest) {
      if (isPlainAttrs(attrsOrFirst)) {
        const { nodes, tags } = collectChildren(rest)
        return attachTags(
          MeowdownHeading.of({
            level: (attrsOrFirst.level as number | undefined) ?? 1,
            setextUnderline: (attrsOrFirst.setextUnderline as number | null | undefined) ?? null,
            closingHashes: (attrsOrFirst.closingHashes as number | null | undefined) ?? null,
          }).create(nodes),
          tags,
        )
      }
      const items = attrsOrFirst != null ? [attrsOrFirst, ...rest] : rest
      const { nodes, tags } = collectChildren(items)
      return attachTags(
        MeowdownHeading.of({
          level: 1,
          setextUnderline: null,
          closingHashes: null,
        }).create(nodes),
        tags,
      )
    },
    blockquote(...children) {
      const { nodes, tags } = collectChildren(children)
      return attachTags(MeowdownBlockquote.create(nodes), tags)
    },
    list(attrsOrFirst, ...rest) {
      if (isPlainAttrs(attrsOrFirst)) {
        const { nodes, tags } = collectChildren(rest)
        return attachTags(
          MeowdownList.of({
            kind: (attrsOrFirst.kind as ListKind | undefined) ?? DEFAULT_LIST_PARAM.kind,
            order: (attrsOrFirst.order as number | null | undefined) ?? null,
            checked: Boolean(attrsOrFirst.checked),
            collapsed: Boolean(attrsOrFirst.collapsed),
            marker: (attrsOrFirst.marker as ListMarker | undefined) ?? null,
            taskMarker: (attrsOrFirst.taskMarker as TaskMarker | undefined) ?? null,
            markerGap: (attrsOrFirst.markerGap as number | undefined) ?? 1,
          }).create(nodes),
          tags,
        )
      }
      const items = attrsOrFirst != null ? [attrsOrFirst, ...rest] : rest
      const { nodes, tags } = collectChildren(items)
      return attachTags(MeowdownList.of(DEFAULT_LIST_PARAM).create(nodes), tags)
    },
    codeBlock(attrsOrFirst, ...rest) {
      if (isPlainAttrs(attrsOrFirst)) {
        const { nodes, tags } = collectChildren(rest)
        return attachTags(
          MeowdownCodeBlock.of({
            language: (attrsOrFirst.language as string | undefined) ?? '',
            fenceStyle: (attrsOrFirst.fenceStyle as CodeBlockFenceStyle | null | undefined) ?? null,
            fenceLength: (attrsOrFirst.fenceLength as number | null | undefined) ?? null,
          }).create(nodes),
          tags,
        )
      }
      const items = attrsOrFirst != null ? [attrsOrFirst, ...rest] : rest
      const { nodes, tags } = collectChildren(items)
      return attachTags(
        MeowdownCodeBlock.of({
          language: '',
          fenceStyle: null,
          fenceLength: null,
        }).create(nodes),
        tags,
      )
    },
    horizontalRule(attrs) {
      return MeowdownHorizontalRule.of({ marker: attrs?.marker ?? null })
    },
    htmlComment(attrs) {
      return MeowdownHTMLComment.of({ content: attrs?.content ?? '' })
    },
    table(...rows) {
      const { nodes, tags } = collectChildren(rows)
      return attachTags(Table.create(nodes), tags)
    },
    tableRow(...cells) {
      const { nodes, tags } = collectChildren(cells)
      return attachTags(TableRow.create(nodes), tags)
    },
    tableCell(attrsOrFirst, ...rest) {
      const hasAttrs = isPlainAttrs(attrsOrFirst)
      const align = hasAttrs ? (attrsOrFirst.align as TableColumnAlign | null | undefined) : null
      const tag = align ? Cell.withMarks([TableCellAlign.of(align)]) : Cell
      const items = hasAttrs ? rest : attrsOrFirst != null ? [attrsOrFirst, ...rest] : rest
      const { nodes, tags } = collectChildren(items)
      if (nodes.length === 1 && nodes[0].isPlot && nodes[0].type === MeowdownParagraph.type) {
        if (tags.a != null) tags.a -= 1
        if (tags.b != null) tags.b -= 1
        return attachTags(tag.create(nodes[0].content), tags)
      }
      return attachTags(tag.create(nodes), tags)
    },
    tableHeaderCell(attrsOrFirst, ...rest) {
      const hasAttrs = isPlainAttrs(attrsOrFirst)
      const align = hasAttrs ? (attrsOrFirst.align as TableColumnAlign | null | undefined) : null
      const tag = align ? HeaderCell.withMarks([TableCellAlign.of(align)]) : HeaderCell
      const items = hasAttrs ? rest : attrsOrFirst != null ? [attrsOrFirst, ...rest] : rest
      const { nodes, tags } = collectChildren(items)
      if (nodes.length === 1 && nodes[0].isPlot && nodes[0].type === MeowdownParagraph.type) {
        if (tags.a != null) tags.a -= 1
        if (tags.b != null) tags.b -= 1
        return attachTags(tag.create(nodes[0].content), tags)
      }
      return attachTags(tag.create(nodes), tags)
    },
  }
}

export interface BoundCommand<Args extends unknown[]> {
  (...args: Args): boolean
  canExec(...args: Args): boolean
}

function runCommand(editor: MeowdownEditor, cmd: Command | Command.Pure): boolean {
  const target = editor.wg ?? ({ state: editor.state } as never)
  const result = (cmd as Command)(target, null)
  if (typeof result === 'boolean') return result
  editor.dispatch(result)
  return true
}

function canExecCommand(editor: MeowdownEditor, cmd: Command | Command.Pure): boolean {
  const target = editor.wg ?? ({ state: editor.state } as never)
  const result = (cmd as Command)(target, null)
  return result !== false
}

function bindCmd<Args extends unknown[]>(
  editor: MeowdownEditor,
  factory: (...args: Args) => Command | Command.Pure,
): BoundCommand<Args> {
  const fn = (...args: Args) => runCommand(editor, factory(...args))
  fn.canExec = (...args: Args) => canExecCommand(editor, factory(...args))
  return fn
}

function bindConstCmd(editor: MeowdownEditor, cmd: Command | Command.Pure): BoundCommand<[]> {
  const fn = () => runCommand(editor, cmd)
  fn.canExec = () => canExecCommand(editor, cmd)
  return fn
}

function createTestCommands(editor: MeowdownEditor) {
  const insertTextCmd = (options: { text: string; from?: number; to?: number }): Command.Pure => {
    return ({ state }) => {
      const from = options.from ?? state.selection.from
      const to = options.to ?? state.selection.to
      const marks = state.sel.activeMarks
      const leaves = textToInlineLeaves(options.text, marks)
      return {
        changes: { from, to, insert: leaves },
        selection: GardSelection.cursor(from + options.text.length),
        scrollIntoView: true,
        userEvent: 'input',
      }
    }
  }

  return {
    undo: bindConstCmd(editor, undo),
    redo: bindConstCmd(editor, redo),
    selectAll: bindConstCmd(editor, selectAll),
    insertText: bindCmd(editor, insertTextCmd),
    insertMarkdown: bindCmd(editor, insertMarkdown),
    insertTrigger: bindCmd(editor, insertTrigger),
    turnIntoText: bindCmd(editor, turnIntoText),
    selectText: bindCmd(editor, selectText),
    deleteBlock: bindCmd(editor, deleteBlock),
    scrollIntoView: bindCmd(editor, scrollIntoView),
    setParagraph: bindConstCmd(editor, setParagraph),
    setHeading: bindCmd(editor, (arg: number | { level: number }) =>
      setHeading(typeof arg === 'number' ? arg : arg.level),
    ),
    toggleHeading: bindCmd(editor, (arg: number | { level: number }) =>
      toggleHeading(typeof arg === 'number' ? arg : arg.level),
    ),
    setBlockquote: bindConstCmd(editor, wrapInBlockquote),
    wrapInBlockquote: bindConstCmd(editor, wrapInBlockquote),
    toggleBlockquote: bindConstCmd(editor, toggleBlockquote),
    setCodeBlock: bindCmd(editor, setCodeBlock),
    toggleCodeBlock: bindCmd(editor, toggleCodeBlock),
    insertSoftBreak: bindConstCmd(editor, insertSoftBreak),
    wrapInList: bindCmd(editor, wrapInList),
    unwrapList: bindCmd(editor, unwrapList),
    toggleList: bindCmd(editor, toggleList),
    indentList: bindCmd(editor, indentList),
    dedentList: bindCmd(editor, dedentList),
    toggleListCollapsed: bindCmd(editor, toggleCollapsed),
    toggleCollapsed: bindCmd(editor, toggleCollapsed),
    toggleTaskChecked: bindCmd(editor, toggleTaskChecked),
    wrapInCircleTask: bindCmd(editor, wrapInCircleTask),
    wrapInSquareTask: bindCmd(editor, wrapInSquareTask),
    cycleBulletOrderedList: bindCmd(editor, cycleBulletOrderedList),
    cycleCheckableList: bindCmd(editor, cycleCheckableList),
    toggleStrong: bindConstCmd(editor, toggleBold),
    toggleBold: bindConstCmd(editor, toggleBold),
    toggleEm: bindConstCmd(editor, toggleItalic),
    toggleItalic: bindConstCmd(editor, toggleItalic),
    toggleCode: bindConstCmd(editor, toggleCode),
    toggleDel: bindConstCmd(editor, toggleStrike),
    toggleStrike: bindConstCmd(editor, toggleStrike),
    toggleHighlight: bindConstCmd(editor, toggleHighlight),
    insertLink: bindCmd(editor, insertLink),
    updateLink: bindCmd(editor, updateLink),
    removeLink: bindCmd(editor, removeLink),
    insertTable: bindCmd(editor, insertTable),
    addTableRowBefore: bindConstCmd(editor, addTableRowBefore),
    addTableRowAbove: bindConstCmd(editor, addTableRowBefore),
    addTableRowAfter: bindConstCmd(editor, addTableRowAfter),
    addTableRowBelow: bindConstCmd(editor, addTableRowAfter),
    addTableColumnBefore: bindConstCmd(editor, addTableColumnBefore),
    addTableColumnAfter: bindConstCmd(editor, addTableColumnAfter),
    deleteTableRow: bindConstCmd(editor, deleteTableRow),
    deleteTableColumn: bindConstCmd(editor, deleteTableColumn),
    deleteTable: bindConstCmd(editor, deleteTable),
    deleteCellSelection: bindConstCmd(editor, clearTableCells),
    clearTableCells: bindConstCmd(editor, clearTableCells),
    setTableColumnAlign: bindCmd(editor, setTableColumnAlign),
    setSearchQuery: bindCmd(editor, setSearchQuery),
    startPendingReplacement: bindCmd(editor, startPendingReplacement),
    appendPendingReplacementText: bindCmd(editor, appendPendingReplacementText),
    acceptPendingReplacement: bindCmd(editor, acceptPendingReplacement),
    discardPendingReplacement: bindCmd(editor, discardPendingReplacement),
  }
}

export type TestCommands = ReturnType<typeof createTestCommands>

export type TestEditor = Omit<MeowdownEditor, 'commands'> & {
  readonly commands: TestCommands
  set(doc: Plot.Doc): void
  exec(cmd: Command | Command.Pure): boolean
}

function resolveSelectionFromTags(
  cx: GardSelection.Context,
  tags: DocTags | undefined,
): GardSelection {
  const { doc } = cx
  if (tags?.a != null && tags?.b != null) {
    return GardSelection.range(tags.a, tags.b)
  }
  if (tags?.a != null) {
    const resolved = doc.resolve(tags.a)
    if (!resolved.parent.node.isTextblock) {
      const after = resolved.nodeAfter
      if (after && after.isLeaf && after.type.isSelectable) {
        return GardSelection.node(tags.a, after)
      }
    }
    return GardSelection.cursor(tags.a)
  }
  return GardSelection.atStart(cx)
}

export function applyDocWithTags(editor: MeowdownEditor, doc: Plot.Doc): void {
  const tags = getNodeTags(doc)
  const current = editor.state
  editor.dispatch({
    changes: { from: 0, to: current.doc.length, insert: doc.content },
    selection: (cx) => resolveSelectionFromTags(cx, tags),
    annotations: Transaction.addToHistory.of(false),
  })
  editor.wg?.flush()
}

export function setupHeadlessFixture(extensionOptions?: EditorExtensionOptions) {
  const extension = defineEditorExtension(extensionOptions)
  const rawEditor = createEditor({ extension })
  const commands = createTestCommands(rawEditor)
  Object.assign(rawEditor.commands, commands)
  const editor = rawEditor as unknown as TestEditor
  editor.set = (doc: Plot.Doc) => applyDocWithTags(rawEditor, doc)
  editor.exec = (cmd: Command | Command.Pure) => runCommand(rawEditor, cmd)

  const n = createNodeBuilders(rawEditor.schema)
  const m = getMarkBuilders()

  return {
    editor,
    n,
    m,

    get schema(): Schema {
      return rawEditor.schema
    },

    get state(): GardState {
      return rawEditor.state
    },

    get doc(): Plot.Doc {
      return rawEditor.state.doc
    },

    get selectionSnapshot(): string {
      return getSelectionSnapshot(rawEditor.state)
    },

    set(doc: Plot.Doc) {
      applyDocWithTags(rawEditor, doc)
    },
  }
}

export type HeadlessFixture = ReturnType<typeof setupHeadlessFixture>
