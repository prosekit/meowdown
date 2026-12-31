import { Elt, Leaf, Mark, Node, Plot, Schema } from 'wordgard/doc'
import { Cell, Doc, HeaderCell, LineBreak, Table, TableRow } from 'wordgard/types'

import { NON_PROSE_ATTRS } from '../utils/non-prose-attrs.ts'

export { Cell, Doc as MeowdownDoc, HeaderCell, LineBreak, Table, TableRow }

export type Frontmatter = string | null

export interface MeowdownDocParam {
  frontmatter: Frontmatter
  frontmatterTight: boolean
}

export interface MeowdownHeadingParam {
  level: number
  setextUnderline: number | null
  closingHashes: number | null
}

export type ListMarker = '.' | ')' | '-' | '*' | '+' | null
export type TaskMarker = 'x' | 'X' | null
export type ListKind = 'bullet' | 'ordered' | 'task' | 'toggle'

export interface MeowdownListParam {
  kind: ListKind
  order: number | null
  checked: boolean
  collapsed: boolean
  marker: ListMarker
  taskMarker: TaskMarker
  markerGap: number
}

export type CodeBlockFenceStyle = 'tilde' | 'indented' | 'dollar'

export interface MeowdownCodeBlockParam {
  language: string
  fenceStyle: CodeBlockFenceStyle | null
  fenceLength: number | null
}

export interface MeowdownHorizontalRuleParam {
  marker: string | null
}

export interface MeowdownHTMLCommentParam {
  content: string
}

export type TableColumnAlign = 'left' | 'center' | 'right'

export const MeowdownFrontmatter = Leaf.Type.define<MeowdownDocParam>('frontmatter', {
  defaultParam: { frontmatter: null, frontmatterTight: false },
  group: Node.Group.Content,
  selectable: false,
  toText: () => '',
  shape: {
    structure: (param) =>
      Elt.mk('div', {
        'data-frontmatter': param.frontmatter ?? '',
        ...(param.frontmatterTight ? { 'data-frontmatter-tight': '' } : {}),
        style: 'display: none',
        ...NON_PROSE_ATTRS,
      }),
  },
})

export const MeowdownParagraph = Plot.define('paragraph', {
  inlineContent: true,
  group: Node.Group.Content,
  defaultBlock: true,
  shape: { element: 'p' },
})

export const MeowdownHeading = Plot.Type.define<MeowdownHeadingParam>('heading', {
  defaultParam: { level: 1, setextUnderline: null, closingHashes: null },
  inlineContent: true,
  group: Node.Group.Content,
  defining: true,
  shape: {
    structure: (param) => {
      const attrs: Record<string, string> = {}
      if (param.setextUnderline != null) {
        attrs['data-setext-underline'] = String(param.setextUnderline)
      }
      if (param.closingHashes != null) {
        attrs['data-closing-hashes'] = String(param.closingHashes)
      }
      return Elt.mk(`h${Math.min(6, Math.max(1, param.level))}`, attrs, [0])
    },
    atom: false,
  },
  parseRules: [
    { selector: 'h1', param: { level: 1, setextUnderline: null, closingHashes: null } },
    { selector: 'h2', param: { level: 2, setextUnderline: null, closingHashes: null } },
    { selector: 'h3', param: { level: 3, setextUnderline: null, closingHashes: null } },
    { selector: 'h4', param: { level: 4, setextUnderline: null, closingHashes: null } },
    { selector: 'h5', param: { level: 5, setextUnderline: null, closingHashes: null } },
    { selector: 'h6', param: { level: 6, setextUnderline: null, closingHashes: null } },
  ],
})

export const MeowdownBlockquote = Plot.define('blockquote', {
  blockContent: Node.Group.Content,
  group: Node.Group.Content,
  shape: { element: 'blockquote' },
  autoJoin: true,
})

function serializeListMarker(value: ListMarker | undefined): string | undefined {
  return value === ')' || value === '*' || value === '+' ? value : undefined
}

function serializeTaskMarker(value: TaskMarker | undefined): string | undefined {
  return value === 'X' ? value : undefined
}

function serializeMarkerGap(value: number | null | undefined): string | undefined {
  return value === 2 || value === 3 || value === 4 ? String(value) : undefined
}

export const DEFAULT_LIST_PARAM: MeowdownListParam = {
  kind: 'bullet',
  order: null,
  checked: false,
  collapsed: false,
  marker: null,
  taskMarker: null,
  markerGap: 1,
}

export const MeowdownList = Plot.Type.define<MeowdownListParam>('list', {
  defaultParam: DEFAULT_LIST_PARAM,
  blockContent: Node.Group.Content,
  group: Node.Group.Content,
  defining: true,
  shape: {
    structure: (param) => {
      const attrs: Record<string, string> = {
        class: 'prosemirror-flat-list meowdown-list',
        'data-list-kind': param.kind,
      }
      if (param.order != null) attrs['data-list-order'] = String(param.order)
      if (param.checked) attrs['data-list-checked'] = ''
      if (param.collapsed) attrs['data-list-collapsed'] = ''
      const marker = serializeListMarker(param.marker)
      if (marker != null) attrs['data-list-marker'] = marker
      const taskMarker = serializeTaskMarker(param.taskMarker)
      if (taskMarker != null) attrs['data-list-task-marker'] = taskMarker
      const gap = serializeMarkerGap(param.markerGap)
      if (gap != null) attrs['data-list-marker-gap'] = gap
      return Elt.mk('div', attrs, [Elt.mk('div', { class: 'list-content' }, [0])])
    },
    atom: false,
  },
})

export const MeowdownCodeBlock = Plot.Type.define<MeowdownCodeBlockParam>('codeBlock', {
  defaultParam: { language: '', fenceStyle: null, fenceLength: null },
  inlineContent: [Leaf.Text, LineBreak],
  group: Node.Group.Content,
  role: Node.Role.Code,
  shape: {
    structure: (param) => {
      const preAttrs: Record<string, string> = { 'data-code-block': '' }
      if (param.language) preAttrs['data-language'] = param.language
      if (param.fenceStyle) preAttrs['data-fence-style'] = param.fenceStyle
      if (param.fenceLength != null && param.fenceLength > 3) {
        preAttrs['data-fence-length'] = String(param.fenceLength)
      }
      const codeAttrs: Record<string, string> = {}
      if (param.language) codeAttrs.class = `language-${param.language}`
      return Elt.mk('pre', preAttrs, [Elt.mk('code', codeAttrs, [0])])
    },
    atom: false,
  },
})

export const MeowdownHorizontalRule = Leaf.Type.define<MeowdownHorizontalRuleParam>(
  'horizontalRule',
  {
    defaultParam: { marker: null },
    group: Node.Group.Content,
    selectable: true,
    toText: () => '---',
    shape: {
      structure: (param) => {
        const attrs: Record<string, string> = { class: 'meowdown-hr' }
        if (param.marker) attrs['data-hr-marker'] = param.marker
        return Elt.mk('div', attrs, [Elt.mk('hr')])
      },
    },
  },
)

export const MeowdownHTMLComment = Leaf.Type.define<MeowdownHTMLCommentParam>('htmlComment', {
  defaultParam: { content: '' },
  group: Node.Group.Content,
  selectable: false,
  toText: () => '',
  shape: {
    structure: (param) =>
      Elt.mk('div', {
        'data-html-comment': param.content,
        style: 'display: none',
        ...NON_PROSE_ATTRS,
      }),
  },
})

export const TableCellAlign = Mark.Type.define<TableColumnAlign>('tableCellAlign', {
  target: Node.Group.TableCell,
  spanning: false,
  validate: (val) => {
    if (val !== 'left' && val !== 'center' && val !== 'right') {
      throw new Error(`Invalid table column align: ${String(val)}`)
    }
  },
  shape: {
    attribute: 'style',
    value: (align) => `text-align: ${align}`,
  },
})

export const MEOWDOWN_NODE_ELEMENTS: readonly Schema.Element[] = [
  Doc,
  MeowdownFrontmatter,
  MeowdownParagraph,
  MeowdownHeading,
  MeowdownBlockquote,
  MeowdownList,
  MeowdownCodeBlock,
  MeowdownHorizontalRule,
  MeowdownHTMLComment,
  LineBreak,
  Table,
  TableRow,
  Cell,
  HeaderCell,
  TableCellAlign,
]

export function isTextLeaf(node: Node): node is Leaf<string> {
  return node.isLeaf && node.type === Leaf.Text
}

export function isLineBreakLeaf(node: Node): boolean {
  return node.isLeaf && node.type === LineBreak.type
}

export function textToInlineLeaves(text: string, marks?: Mark.Set): Leaf[] {
  if (text.length === 0) return []
  const normalized = text.includes('\r') ? text.replaceAll(/\r\n?/g, '\n') : text
  if (!normalized.includes('\n')) {
    return [Leaf.text(normalized, marks)]
  }
  const parts = normalized.split('\n')
  const leaves: Leaf[] = []
  for (let i = 0; i < parts.length; i++) {
    if (i > 0) leaves.push(LineBreak)
    if (parts[i].length > 0) leaves.push(Leaf.text(parts[i], marks))
  }
  return leaves
}

export function getPlotText(plot: { content: readonly Node[] }): string {
  const content = plot.content
  const count = content.length
  if (count === 0) return ''
  if (count === 1 && isTextLeaf(content[0])) return content[0].param
  let text = ''
  for (let i = 0; i < count; i++) {
    const child = content[i]
    if (isTextLeaf(child)) text += child.param
    else if (isLineBreakLeaf(child)) text += '\n'
  }
  return text
}

export function getDocFrontmatter(doc: Plot.Doc): {
  frontmatter: Frontmatter
  frontmatterTight: boolean
} {
  const first = doc.content[0]
  if (first && first.isLeaf && first.type === MeowdownFrontmatter) {
    const param = first.param as MeowdownDocParam
    return {
      frontmatter: param.frontmatter,
      frontmatterTight: param.frontmatterTight,
    }
  }
  return { frontmatter: null, frontmatterTight: false }
}

export function getTableCellAlign(cell: Plot): TableColumnAlign | null {
  const mark = TableCellAlign.isInSet(cell.tag.marks)
  return mark ? mark.value : null
}
