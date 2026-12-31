import type {
  MarkdownCodeBlock,
  MarkdownDocument,
  MarkdownHeading,
  MarkdownListItem,
  MarkdownTableCell,
} from '@meowdown/markdown'
import { Elt, Leaf, Mark, Node, Plot, Schema, parse } from 'wordgard/doc'
import { GardState } from 'wordgard/state'
import {
  BlockCell,
  BlockHeaderCell,
  Blockquote,
  CodeBlock,
  CodeBlockLanguage,
  Doc,
  Heading,
  HorizontalRule,
  LineBreak,
  Paragraph,
  Table,
  TableRow,
} from 'wordgard/types'

export {
  BlockCell,
  BlockHeaderCell,
  Blockquote,
  CodeBlock,
  CodeBlockLanguage,
  Doc,
  Heading,
  HorizontalRule,
  LineBreak,
  Paragraph,
  Table,
  TableRow,
}

export type ListItemAttrs = Omit<MarkdownListItem, 'type' | 'position' | 'children'>

export const ListItem = Plot.Type.define<ListItemAttrs>('ListItem', {
  group: Node.Group.Content,
  blockContent: Node.Group.Content,
  defining: true,
  defaultParam: { kind: 'bullet', checked: false, collapsed: false },
  shape: {
    element: 'div',
    selector: 'div[data-list-kind]',
    attributes(item) {
      const attrs: Record<string, string> = { 'data-list-kind': item.kind, role: 'listitem' }
      if (item.kind === 'task') attrs['data-checked'] = String(item.checked)
      if (item.collapsed) attrs['data-collapsed'] = 'true'
      if (item.order != null) attrs['data-order'] = String(item.order)
      return attrs
    },
  },
})

export const CellAlign = Mark.Type.define<NonNullable<MarkdownTableCell['align']>>('CellAlign', {
  target: Node.Group.TableCell,
  shape: {
    attribute: 'data-align',
    value: 0,
    readAttribute(value) {
      return value === 'left' || value === 'center' || value === 'right' ? value : parse.Reject
    },
  },
})

export const HeadingSyntax = Mark.Type.define<
  Pick<MarkdownHeading, 'setextUnderline' | 'closingHashes'>
>('HeadingSyntax', {
  target: Heading,
  keepOnSplit: false,
  shape: { attributes: {} },
})

export const Fence = Mark.Type.define<Pick<MarkdownCodeBlock, 'fenceLength' | 'fenceStyle'>>(
  'Fence',
  {
    target: CodeBlock,
    shape: {
      attribute: 'data-fence',
      value({ fenceStyle, fenceLength }) {
        if (fenceStyle === 'dollar') return '$$'
        if (fenceStyle === 'indented') return 'indented'
        return (fenceStyle === 'tilde' ? '~' : '`').repeat(fenceLength ?? 3)
      },
      readAttribute(value) {
        if (value === '$$') return { fenceLength: undefined, fenceStyle: 'dollar' }
        if (value === 'indented') return { fenceLength: undefined, fenceStyle: 'indented' }
        if (!/^(?:~{3,}|`{3,})$/.test(value)) return parse.Reject
        return {
          fenceStyle: value[0] === '~' ? 'tilde' : undefined,
          fenceLength: value.length > 3 ? value.length : undefined,
        }
      },
    },
  },
)

export const RuleMarker = Mark.Type.define<string>('RuleMarker', {
  target: HorizontalRule,
  validate: 'string',
  shape: { attribute: 'data-marker', value: 0 },
})

export const HTMLComment = Leaf.Type.define<string>('HTMLComment', {
  group: Node.Group.Content,
  validate: 'string',
  selectable: true,
  shape: {
    element: 'div',
    selector: 'div[data-html-comment]',
    attributes: (value) => ({
      'data-html-comment': value,
      style: 'display:none',
      spellcheck: 'false',
    }),
    readElement: (element) => element.getAttribute('data-html-comment') ?? '',
  },
  toText: (node) => String(node.param),
})

export const Frontmatter = Leaf.Type.define<
  Pick<MarkdownDocument, 'frontmatter' | 'frontmatterTight'>
>('Frontmatter', {
  group: Node.Group.Content,
  shape: { structure: Elt.mk('div', { hidden: '', 'data-frontmatter': '' }, []) },
  toText: () => '',
})

const elements = [
  Doc,
  Paragraph,
  Heading,
  HeadingSyntax,
  Blockquote,
  ListItem,
  CodeBlock,
  CodeBlockLanguage,
  Fence,
  HorizontalRule,
  RuleMarker,
  HTMLComment,
  Frontmatter,
  Table,
  TableRow,
  BlockCell,
  BlockHeaderCell,
  Schema.Override.plotContent(BlockCell, Paragraph),
  Schema.Override.plotContent(BlockHeaderCell, Paragraph),
  CellAlign,
  LineBreak,
]
export const documentSchema = Schema.define(elements)
export const schema = GardState.schemaElement.of(elements)
