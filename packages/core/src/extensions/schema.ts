import { Leaf, type Mark, type Node, type Plot, type Schema } from 'wordgard/doc'

import {
  Cell,
  DEFAULT_LIST_PARAM,
  getMeowdownSchema,
  HeaderCell,
  LineBreak,
  MdCode,
  MdDel,
  MdEm,
  MdFile,
  MdHighlight,
  MdImage,
  MdLinkText,
  MdLinkTitle,
  MdLinkUri,
  MdMark,
  MdMath,
  MdPack,
  MdStrong,
  MdTag,
  MdWikilink,
  MeowdownBlockquote,
  MeowdownCodeBlock,
  MeowdownDoc,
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
  type MdFileAttrs,
  type MdImageAttrs,
  type MdLinkTextAttrs,
  type MdMathAttrs,
  type MdPackAttrs,
  type MdWikilinkAttrs,
  type MeowdownCodeBlockParam,
  type MeowdownDocParam,
  type MeowdownHeadingParam,
  type MeowdownHorizontalRuleParam,
  type MeowdownHTMLCommentParam,
  type MeowdownListParam,
  type TableColumnAlign,
} from '../schema/index.ts'

export interface SingletonMarkBuilder {
  (text: string): readonly Leaf<string>[]
  create(): Mark<null>
}

export interface ParameterizedMarkBuilder<T> {
  (attrs: T, text: string): readonly Leaf<string>[]
  create(attrs: T): Mark<T>
}

export interface PackMarkBuilder {
  (attrs: MdPackAttrs | readonly MdPackAttrs[], text: string): readonly Leaf<string>[]
  create(attrs: MdPackAttrs | readonly MdPackAttrs[]): Mark<readonly MdPackAttrs[]>
}

export interface TypedMarkBuilders {
  readonly mdMark: SingletonMarkBuilder
  readonly mdEm: SingletonMarkBuilder
  readonly mdStrong: SingletonMarkBuilder
  readonly mdCode: SingletonMarkBuilder
  readonly mdLinkText: ParameterizedMarkBuilder<MdLinkTextAttrs>
  readonly mdLinkUri: SingletonMarkBuilder
  readonly mdLinkTitle: SingletonMarkBuilder
  readonly mdDel: SingletonMarkBuilder
  readonly mdHighlight: SingletonMarkBuilder
  readonly mdTag: SingletonMarkBuilder
  readonly mdWikilink: ParameterizedMarkBuilder<MdWikilinkAttrs>
  readonly mdImage: ParameterizedMarkBuilder<MdImageAttrs>
  readonly mdFile: ParameterizedMarkBuilder<MdFileAttrs>
  readonly mdMath: ParameterizedMarkBuilder<MdMathAttrs>
  readonly mdPack: PackMarkBuilder
}

function makeSingletonMarkBuilder(mark: Mark<null>): SingletonMarkBuilder {
  const fn = (text: string): readonly Leaf<string>[] => [Leaf.text(text, [mark])]
  fn.create = () => mark
  return fn
}

function makeParamMarkBuilder<T>(type: Mark.Type<T>): ParameterizedMarkBuilder<T> {
  const fn = (attrs: T, text: string): readonly Leaf<string>[] => [
    Leaf.text(text, [type.of(attrs)]),
  ]
  fn.create = (attrs: T) => type.of(attrs)
  return fn
}

function isPackArray(attrs: MdPackAttrs | readonly MdPackAttrs[]): attrs is readonly MdPackAttrs[] {
  return Array.isArray(attrs)
}

function makePackMarkBuilder(): PackMarkBuilder {
  const toArray = (attrs: MdPackAttrs | readonly MdPackAttrs[]): readonly MdPackAttrs[] =>
    isPackArray(attrs) ? attrs : [attrs]
  const fn = (
    attrs: MdPackAttrs | readonly MdPackAttrs[],
    text: string,
  ): readonly Leaf<string>[] => [Leaf.text(text, [MdPack.of(toArray(attrs))])]
  fn.create = (attrs: MdPackAttrs | readonly MdPackAttrs[]) => MdPack.of(toArray(attrs))
  return fn
}

const SHARED_MARK_BUILDERS: TypedMarkBuilders = {
  mdMark: makeSingletonMarkBuilder(MdMark),
  mdEm: makeSingletonMarkBuilder(MdEm),
  mdStrong: makeSingletonMarkBuilder(MdStrong),
  mdCode: makeSingletonMarkBuilder(MdCode),
  mdLinkText: makeParamMarkBuilder(MdLinkText),
  mdLinkUri: makeSingletonMarkBuilder(MdLinkUri),
  mdLinkTitle: makeSingletonMarkBuilder(MdLinkTitle),
  mdDel: makeSingletonMarkBuilder(MdDel),
  mdHighlight: makeSingletonMarkBuilder(MdHighlight),
  mdTag: makeSingletonMarkBuilder(MdTag),
  mdWikilink: makeParamMarkBuilder(MdWikilink),
  mdImage: makeParamMarkBuilder(MdImage),
  mdFile: makeParamMarkBuilder(MdFile),
  mdMath: makeParamMarkBuilder(MdMath),
  mdPack: makePackMarkBuilder(),
}

type NodeChildInput = Node | string | readonly Node[]

function flattenChildren(items: readonly NodeChildInput[]): Node[] {
  const result: Node[] = []
  for (const item of items) {
    if (typeof item === 'string') {
      result.push(...textToInlineLeaves(item))
    } else if (Array.isArray(item)) {
      result.push(...item)
    } else {
      result.push(item as Node)
    }
  }
  return result
}

export interface TypedNodeBuilders {
  readonly schema: Schema
  doc(...children: NodeChildInput[]): Plot.Doc
  frontmatter(param?: Partial<MeowdownDocParam>): Leaf<MeowdownDocParam>
  paragraph(...children: NodeChildInput[]): Plot
  heading(param: Partial<MeowdownHeadingParam>, ...children: NodeChildInput[]): Plot
  blockquote(...children: NodeChildInput[]): Plot
  list(param: Partial<MeowdownListParam>, ...children: NodeChildInput[]): Plot
  codeBlock(param: Partial<MeowdownCodeBlockParam>, ...children: NodeChildInput[]): Plot
  horizontalRule(param?: Partial<MeowdownHorizontalRuleParam>): Leaf<MeowdownHorizontalRuleParam>
  htmlComment(param?: Partial<MeowdownHTMLCommentParam>): Leaf<MeowdownHTMLCommentParam>
  lineBreak(): Leaf<null>
  table(...rows: NodeChildInput[]): Plot
  tableRow(...cells: NodeChildInput[]): Plot
  tableCell(align: TableColumnAlign | null, ...children: NodeChildInput[]): Plot
  tableHeaderCell(align: TableColumnAlign | null, ...children: NodeChildInput[]): Plot
}

function createNodeBuildersFor(schema: Schema): TypedNodeBuilders {
  return {
    schema,
    doc(...children) {
      return schema.doc(flattenChildren(children))
    },
    frontmatter(param) {
      return MeowdownFrontmatter.of({
        frontmatter: param?.frontmatter ?? null,
        frontmatterTight: param?.frontmatterTight ?? false,
      })
    },
    paragraph(...children) {
      return MeowdownParagraph.create(flattenChildren(children))
    },
    heading(param, ...children) {
      return MeowdownHeading.of({
        level: param.level ?? 1,
        setextUnderline: param.setextUnderline ?? null,
        closingHashes: param.closingHashes ?? null,
      }).create(flattenChildren(children))
    },
    blockquote(...children) {
      return MeowdownBlockquote.create(flattenChildren(children))
    },
    list(param, ...children) {
      return MeowdownList.of({ ...DEFAULT_LIST_PARAM, ...param }).create(flattenChildren(children))
    },
    codeBlock(param, ...children) {
      return MeowdownCodeBlock.of({
        language: param.language ?? '',
        fenceStyle: param.fenceStyle ?? null,
        fenceLength: param.fenceLength ?? null,
      }).create(flattenChildren(children))
    },
    horizontalRule(param) {
      return MeowdownHorizontalRule.of({ marker: param?.marker ?? null })
    },
    htmlComment(param) {
      return MeowdownHTMLComment.of({ content: param?.content ?? '' })
    },
    lineBreak() {
      return LineBreak
    },
    table(...rows) {
      return Table.create(flattenChildren(rows))
    },
    tableRow(...cells) {
      return TableRow.create(flattenChildren(cells))
    },
    tableCell(align, ...children) {
      const tag = align ? Cell.withMarks([TableCellAlign.of(align)]) : Cell
      return tag.create(flattenChildren(children))
    },
    tableHeaderCell(align, ...children) {
      const tag = align ? HeaderCell.withMarks([TableCellAlign.of(align)]) : HeaderCell
      return tag.create(flattenChildren(children))
    },
  }
}

let sharedNodeBuilders: TypedNodeBuilders | undefined
const nodeBuildersBySchema = new WeakMap<Schema, TypedNodeBuilders>()

export function getSharedSchema(): Schema {
  return getMeowdownSchema()
}

export function getNodeBuilders(): TypedNodeBuilders {
  sharedNodeBuilders ??= createNodeBuildersFor(getMeowdownSchema())
  return sharedNodeBuilders
}

export function getMarkBuilders(): TypedMarkBuilders {
  return SHARED_MARK_BUILDERS
}

export function getMarkBuildersForSchema(_schema?: Schema): TypedMarkBuilders {
  return SHARED_MARK_BUILDERS
}

export function getNodeBuildersForSchema(schema: Schema): TypedNodeBuilders {
  if (schema === getMeowdownSchema()) return getNodeBuilders()
  let cached = nodeBuildersBySchema.get(schema)
  if (!cached) {
    cached = createNodeBuildersFor(schema)
    nodeBuildersBySchema.set(schema, cached)
  }
  return cached
}

export { MeowdownDoc }
