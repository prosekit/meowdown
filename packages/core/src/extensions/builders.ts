import { once } from '@ocavue/utils'
import { Leaf, type Mark, type Node, Plot } from 'wordgard/doc'

import { setDocFrontmatter, type DocFrontmatter } from './frontmatter.ts'
import type {
  MeowdownCodeBlockAttrs,
  MeowdownHeadingAttrs,
  MeowdownHorizontalRuleAttrs,
  MeowdownHTMLCommentAttrs,
  MeowdownListAttrs,
  MeowdownTableCellAttrs,
} from './node-attrs.ts'
import {
  Blockquote,
  Cell,
  CellAlign,
  CodeBlock,
  DEFAULT_LIST_ATTRS,
  getSharedSchema,
  HeaderCell,
  Heading,
  HorizontalRule,
  HTMLComment,
  LineBreak,
  List,
  Paragraph,
  Table,
  TableRow,
} from './schema.ts'

export type InlineChild = string | Node

/**
 * Convert text to leaves. A `\n` becomes a line break leaf.
 */
export function textToLeaves(text: string): Leaf[] {
  const leaves: Leaf[] = []
  let start = 0
  while (true) {
    const end = text.indexOf('\n', start)
    const line = end === -1 ? text.slice(start) : text.slice(start, end)
    if (line) leaves.push(Leaf.text(line))
    if (end === -1) break
    leaves.push(LineBreak)
    start = end + 1
  }
  return leaves
}

function toInlineContent(children: readonly InlineChild[]): Node[] {
  const content: Node[] = []
  for (const child of children) {
    if (typeof child === 'string') {
      content.push(...textToLeaves(child))
    } else if (child.isPlot && child.type === Paragraph.type) {
      content.push(...child.content)
    } else {
      content.push(child)
    }
  }
  return content
}

function isAttrs<Attrs extends object>(value: unknown): value is Attrs {
  return (
    value != null &&
    typeof value === 'object' &&
    !(value instanceof Plot) &&
    !(value instanceof Leaf)
  )
}

function splitAttrs<Attrs extends object, Child>(
  args: ReadonlyArray<Attrs | Child>,
): [attrs: Attrs | undefined, children: Child[]] {
  const first = args[0]
  if (isAttrs<Attrs>(first)) return [first, args.slice(1) as Child[]]
  return [undefined, args as Child[]]
}

function createCell(
  tag: Plot.Tag<null>,
  args: ReadonlyArray<MeowdownTableCellAttrs | InlineChild>,
) {
  const [attrs, children] = splitAttrs<MeowdownTableCellAttrs, InlineChild>(args)
  const marks: Mark.Set = attrs?.align ? [CellAlign.of(attrs.align)] : []
  return tag.withMarks(marks).create(toInlineContent(children))
}

export interface NodeBuilders {
  doc: (...args: Array<Partial<DocFrontmatter> | Node>) => Plot.Doc
  text: (text: string) => Leaf
  paragraph: (...children: InlineChild[]) => Plot
  heading: (...args: Array<Partial<MeowdownHeadingAttrs> | InlineChild>) => Plot
  blockquote: (...children: Node[]) => Plot
  list: (...args: Array<MeowdownListAttrs | Node>) => Plot
  codeBlock: (...args: Array<Partial<MeowdownCodeBlockAttrs> | string>) => Plot
  horizontalRule: (attrs?: MeowdownHorizontalRuleAttrs) => Leaf
  htmlComment: (attrs: MeowdownHTMLCommentAttrs) => Leaf
  table: (...rows: Node[]) => Plot
  tableRow: (...cells: Node[]) => Plot
  tableCell: (...args: Array<MeowdownTableCellAttrs | InlineChild>) => Plot
  tableHeaderCell: (...args: Array<MeowdownTableCellAttrs | InlineChild>) => Plot
}

/**
 * Node builders bound to the shared schema.
 */
export const getNodeBuilders: () => NodeBuilders = /* @__PURE__ */ once((): NodeBuilders => {
  return {
    doc: (...args) => {
      const [attrs, children] = splitAttrs<Partial<DocFrontmatter>, Node>(args)
      const doc = getSharedSchema().doc(children.length > 0 ? children : [Paragraph.create()])
      return attrs ? setDocFrontmatter(doc, attrs) : doc
    },
    text: (text) => Leaf.text(text),
    paragraph: (...children) => Paragraph.create(toInlineContent(children)),
    heading: (...args) => {
      const [attrs, children] = splitAttrs<Partial<MeowdownHeadingAttrs>, InlineChild>(args)
      return Heading.of({
        level: attrs?.level ?? 1,
        setextUnderline: attrs?.setextUnderline ?? null,
        closingHashes: attrs?.closingHashes ?? null,
      }).create(toInlineContent(children))
    },
    blockquote: (...children) => Blockquote.create(children),
    list: (...args) => {
      const [attrs, children] = splitAttrs<MeowdownListAttrs, Node>(args)
      return List.of(normalizeListAttrs(attrs)).create(
        children.length > 0 ? children : [Paragraph.create()],
      )
    },
    codeBlock: (...args) => {
      const [attrs, children] = splitAttrs<Partial<MeowdownCodeBlockAttrs>, string>(args)
      return CodeBlock.of({
        language: attrs?.language ?? '',
        fenceStyle: attrs?.fenceStyle ?? null,
        fenceLength: attrs?.fenceLength ?? null,
      }).create(textToLeaves(children.join('')))
    },
    horizontalRule: (attrs) => HorizontalRule.of({ marker: attrs?.marker ?? null }),
    htmlComment: (attrs) => HTMLComment.of({ content: attrs.content }),
    table: (...rows) => Table.create(rows),
    tableRow: (...cells) => TableRow.create(cells),
    tableCell: (...args) => createCell(Cell, args),
    tableHeaderCell: (...args) => createCell(HeaderCell, args),
  }
})

/**
 * Fill every list attribute, so that equal items have equal tags.
 */
export function normalizeListAttrs(
  attrs: MeowdownListAttrs | undefined,
): Required<MeowdownListAttrs> {
  return {
    kind: attrs?.kind ?? DEFAULT_LIST_ATTRS.kind,
    order: attrs?.order ?? null,
    checked: !!attrs?.checked,
    collapsed: !!attrs?.collapsed,
    marker: attrs?.marker ?? null,
    taskMarker: attrs?.taskMarker ?? null,
    markerGap: attrs?.markerGap ?? 1,
  }
}
