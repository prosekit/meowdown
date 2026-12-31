import type { Node, Plot, Schema } from 'wordgard/doc'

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

type InlineChild = string | Node

function toInlineNodes(children: InlineChild[]): Node[] {
  const result: Node[] = []
  for (const child of children) {
    if (typeof child === 'string') {
      result.push(...textToInlineLeaves(child))
    } else {
      result.push(child)
    }
  }
  return result
}

export interface NodeBuilders {
  doc: (
    attrsOrFirst?: { frontmatter?: Frontmatter; frontmatterTight?: boolean } | Node,
    ...rest: Node[]
  ) => Plot.Doc
  paragraph: (...children: InlineChild[]) => Plot
  heading: (
    attrsOrFirst:
      | { level?: number; setextUnderline?: number | null; closingHashes?: number | null }
      | InlineChild,
    ...rest: InlineChild[]
  ) => Plot
  blockquote: (...children: Node[]) => Plot
  list: (
    attrsOrFirst:
      | {
          kind?: ListKind
          order?: number | null
          checked?: boolean
          collapsed?: boolean
          marker?: ListMarker
          taskMarker?: TaskMarker
          markerGap?: number
        }
      | Node,
    ...rest: Node[]
  ) => Plot
  codeBlock: (
    attrsOrFirst?:
      | { language?: string; fenceStyle?: CodeBlockFenceStyle | null; fenceLength?: number | null }
      | InlineChild,
    ...rest: InlineChild[]
  ) => Plot
  horizontalRule: (attrs?: { marker?: string | null }) => Node
  htmlComment: (attrs?: { content?: string }) => Node
  table: (...rows: Node[]) => Plot
  tableRow: (...cells: Node[]) => Plot
  tableCell: (
    attrsOrFirst?: { align?: TableColumnAlign | null } | InlineChild,
    ...rest: InlineChild[]
  ) => Plot
  tableHeaderCell: (
    attrsOrFirst?: { align?: TableColumnAlign | null } | InlineChild,
    ...rest: InlineChild[]
  ) => Plot
}

function isPlainAttrs(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !('isPlot' in value) && !('isLeaf' in value)
}

export function createNodeBuilders(schema: Schema = getMeowdownSchema()): NodeBuilders {
  return {
    doc(attrsOrFirst, ...rest) {
      if (isPlainAttrs(attrsOrFirst)) {
        const children = [...rest]
        const fm = attrsOrFirst.frontmatter as Frontmatter | undefined
        if (fm != null) {
          children.unshift(
            MeowdownFrontmatter.of({
              frontmatter: fm,
              frontmatterTight: !!attrsOrFirst.frontmatterTight,
            }),
          )
        }
        return schema.doc(children)
      }
      const children = attrsOrFirst ? [attrsOrFirst, ...rest] : rest
      return schema.doc(children)
    },
    paragraph(...children) {
      return MeowdownParagraph.create(toInlineNodes(children))
    },
    heading(attrsOrFirst, ...rest) {
      if (isPlainAttrs(attrsOrFirst)) {
        return MeowdownHeading.of({
          level: (attrsOrFirst.level as number | undefined) ?? 1,
          setextUnderline: (attrsOrFirst.setextUnderline as number | null | undefined) ?? null,
          closingHashes: (attrsOrFirst.closingHashes as number | null | undefined) ?? null,
        }).create(toInlineNodes(rest))
      }
      return MeowdownHeading.of({
        level: 1,
        setextUnderline: null,
        closingHashes: null,
      }).create(toInlineNodes([attrsOrFirst, ...rest]))
    },
    blockquote(...children) {
      return MeowdownBlockquote.create(children)
    },
    list(attrsOrFirst, ...rest) {
      if (isPlainAttrs(attrsOrFirst)) {
        return MeowdownList.of({
          kind: (attrsOrFirst.kind as ListKind | undefined) ?? DEFAULT_LIST_PARAM.kind,
          order: (attrsOrFirst.order as number | null | undefined) ?? null,
          checked: Boolean(attrsOrFirst.checked),
          collapsed: Boolean(attrsOrFirst.collapsed),
          marker: (attrsOrFirst.marker as ListMarker | undefined) ?? null,
          taskMarker: (attrsOrFirst.taskMarker as TaskMarker | undefined) ?? null,
          markerGap: (attrsOrFirst.markerGap as number | undefined) ?? 1,
        }).create(rest)
      }
      return MeowdownList.of(DEFAULT_LIST_PARAM).create([attrsOrFirst, ...rest])
    },
    codeBlock(attrsOrFirst, ...rest) {
      if (isPlainAttrs(attrsOrFirst)) {
        return MeowdownCodeBlock.of({
          language: (attrsOrFirst.language as string | undefined) ?? '',
          fenceStyle: (attrsOrFirst.fenceStyle as CodeBlockFenceStyle | null | undefined) ?? null,
          fenceLength: (attrsOrFirst.fenceLength as number | null | undefined) ?? null,
        }).create(toInlineNodes(rest))
      }
      const items = attrsOrFirst != null ? [attrsOrFirst, ...rest] : rest
      return MeowdownCodeBlock.of({
        language: '',
        fenceStyle: null,
        fenceLength: null,
      }).create(toInlineNodes(items))
    },
    horizontalRule(attrs) {
      return MeowdownHorizontalRule.of({ marker: attrs?.marker ?? null })
    },
    htmlComment(attrs) {
      return MeowdownHTMLComment.of({ content: attrs?.content ?? '' })
    },
    table(...rows) {
      return Table.create(rows)
    },
    tableRow(...cells) {
      return TableRow.create(cells)
    },
    tableCell(attrsOrFirst, ...rest) {
      if (isPlainAttrs(attrsOrFirst)) {
        const align = attrsOrFirst.align as TableColumnAlign | null | undefined
        const tag = align ? Cell.withMarks([TableCellAlign.of(align)]) : Cell
        return tag.create(toInlineNodes(rest))
      }
      const items = attrsOrFirst != null ? [attrsOrFirst, ...rest] : rest
      return Cell.create(toInlineNodes(items))
    },
    tableHeaderCell(attrsOrFirst, ...rest) {
      if (isPlainAttrs(attrsOrFirst)) {
        const align = attrsOrFirst.align as TableColumnAlign | null | undefined
        const tag = align ? HeaderCell.withMarks([TableCellAlign.of(align)]) : HeaderCell
        return tag.create(toInlineNodes(rest))
      }
      const items = attrsOrFirst != null ? [attrsOrFirst, ...rest] : rest
      return HeaderCell.create(toInlineNodes(items))
    },
  }
}

export function setupHeadlessFixture() {
  const schema = getMeowdownSchema()
  const n = createNodeBuilders(schema)
  return { schema, n }
}
