import { once } from '@ocavue/utils'
import { Elt, Leaf, Mark, Node, Plot, Schema } from 'wordgard/doc'
import { Cell, HeaderCell, LineBreak, Table, TableRow } from 'wordgard/types'

import { NON_PROSE_ATTRS } from '../utils/non-prose-attrs.ts'

import type {
  MeowdownCodeBlockAttrs,
  MeowdownHeadingAttrs,
  MeowdownHorizontalRuleAttrs,
  MeowdownHTMLCommentAttrs,
  MeowdownListAttrs,
  TableColumnAlign,
} from './node-attrs.ts'
import type { NodeName } from './node-names.ts'

const Content = Node.Group.Content

function compactAttributes(attributes: Record<string, string | undefined>): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [name, value] of Object.entries(attributes)) {
    if (value != null) result[name] = value
  }
  return result
}

export const Doc: Plot.Type<null> = /* @__PURE__ */ Plot.defineDoc({ blockContent: Content })

export const Paragraph: Plot.Tag<null> = /* @__PURE__ */ Plot.define(
  'paragraph' satisfies NodeName,
  {
    inlineContent: true,
    group: Content,
    defaultBlock: true,
    preserveWhitespace: true,
    cursorBarrier: false,
    shape: { element: 'p' },
  },
)

export const Heading: Plot.Type<MeowdownHeadingAttrs> = /* @__PURE__ */ Plot.Type.define(
  'heading' satisfies NodeName,
  {
    defaultParam: { level: 1, setextUnderline: null, closingHashes: null },
    inlineContent: true,
    group: Content,
    defining: true,
    preserveWhitespace: true,
    cursorBarrier: false,
    shape: {
      structure: (attrs) => {
        return Elt.mk(
          `h${attrs.level}`,
          compactAttributes({
            'data-setext-underline':
              attrs.setextUnderline != null ? String(attrs.setextUnderline) : undefined,
            'data-closing-hashes':
              attrs.closingHashes != null ? String(attrs.closingHashes) : undefined,
          }),
          [0],
        )
      },
      atom: false,
    },
    parseRules: [1, 2, 3, 4, 5, 6].map((level) => ({
      selector: `h${level}`,
      param: { level, setextUnderline: null, closingHashes: null },
    })),
  },
)

export const Blockquote: Plot.Tag<null> = /* @__PURE__ */ Plot.define(
  'blockquote' satisfies NodeName,
  {
    blockContent: Content,
    group: Content,
    defining: true,
    shape: { element: 'blockquote' },
  },
)

export const DEFAULT_LIST_ATTRS: Readonly<Required<MeowdownListAttrs>> = {
  kind: 'bullet',
  order: null,
  checked: false,
  collapsed: false,
  marker: null,
  taskMarker: null,
  markerGap: 1,
}

function getListMarkers(attrs: MeowdownListAttrs): Elt[] {
  if (attrs.kind !== 'task') return []
  return [
    Elt.mk('label', [
      Elt.mk(
        'input',
        compactAttributes({ type: 'checkbox', checked: attrs.checked ? '' : undefined }),
      ),
    ]),
  ]
}

/**
 * One list item. Adjacent `list` plots render as one list.
 */
export const List: Plot.Type<MeowdownListAttrs> = /* @__PURE__ */ Plot.Type.define(
  'list' satisfies NodeName,
  {
    defaultParam: DEFAULT_LIST_ATTRS,
    blockContent: Content,
    group: Content,
    role: Node.Role.List,
    defining: true,
    shape: {
      structure: (attrs) => {
        return Elt.mk(
          'div',
          compactAttributes({
            class: 'prosemirror-flat-list',
            'data-list-kind': attrs.kind ?? 'bullet',
            'data-list-order': attrs.order != null ? String(attrs.order) : undefined,
            'data-list-checked': attrs.checked ? '' : undefined,
            'data-list-collapsed': attrs.collapsed ? '' : undefined,
            'data-list-marker':
              attrs.marker === ')' || attrs.marker === '*' || attrs.marker === '+'
                ? attrs.marker
                : undefined,
            'data-list-task-marker': attrs.taskMarker === 'X' ? 'X' : undefined,
            'data-list-marker-gap':
              attrs.markerGap === 2 || attrs.markerGap === 3 || attrs.markerGap === 4
                ? String(attrs.markerGap)
                : undefined,
            style:
              attrs.order != null ? `--prosemirror-flat-list-order: ${attrs.order};` : undefined,
          }),
          [
            Elt.mk(
              'div',
              { class: 'list-marker list-marker-click-target', contenteditable: 'false' },
              getListMarkers(attrs),
            ),
            Elt.mk('div', { class: 'list-content' }, [0]),
          ],
        )
      },
      atom: false,
    },
  },
)

export const CodeBlock: Plot.Type<MeowdownCodeBlockAttrs> = /* @__PURE__ */ Plot.Type.define(
  'codeBlock' satisfies NodeName,
  {
    defaultParam: { language: '', fenceStyle: null, fenceLength: null },
    inlineContent: [Leaf.Text, LineBreak],
    group: Content,
    role: Node.Role.Code,
    defining: true,
    cursorBarrier: false,
    shape: {
      structure: (attrs) => {
        return Elt.mk(
          'pre',
          compactAttributes({
            'data-code-block': '',
            'data-language': attrs.language || undefined,
            'data-fence-style': attrs.fenceStyle ?? undefined,
            'data-fence-length': attrs.fenceLength != null ? String(attrs.fenceLength) : undefined,
          }),
          [
            Elt.mk(
              'code',
              compactAttributes({
                class: attrs.language ? `language-${attrs.language}` : undefined,
              }),
              [0],
            ),
          ],
        )
      },
      atom: false,
    },
  },
)

export const HorizontalRule: Leaf.Type<MeowdownHorizontalRuleAttrs> =
  /* @__PURE__ */ Leaf.Type.define('horizontalRule' satisfies NodeName, {
    defaultParam: { marker: null },
    group: Content,
    selectable: true,
    toText: () => '---',
    shape: {
      structure: (attrs) => {
        return Elt.mk(
          'div',
          compactAttributes({
            class: 'prosekit-horizontal-rule',
            'data-hr-marker': attrs.marker ?? undefined,
          }),
          [Elt.mk('hr')],
        )
      },
    },
  })

export const HTMLComment: Leaf.Type<MeowdownHTMLCommentAttrs> = /* @__PURE__ */ Leaf.Type.define(
  'htmlComment' satisfies NodeName,
  {
    defaultParam: { content: '' },
    group: Content,
    selectable: false,
    shape: {
      structure: (attrs) => {
        return Elt.mk('div', {
          'data-html-comment': attrs.content,
          style: 'display: none',
          ...NON_PROSE_ATTRS,
        })
      },
    },
  },
)

/**
 * The column alignment of a table cell.
 */
export const CellAlign: Mark.Type<TableColumnAlign> = /* @__PURE__ */ Mark.Type.define(
  'cellAlign',
  {
    target: [Cell, HeaderCell],
    shape: { attribute: 'data-align', value: 0 },
  },
)

export { Cell, HeaderCell, LineBreak, Table, TableRow }

export const SCHEMA_ELEMENTS: readonly Schema.Element[] = [
  Doc,
  Paragraph,
  Leaf.Text,
  LineBreak,
  Heading,
  Blockquote,
  List,
  CodeBlock,
  HorizontalRule,
  HTMLComment,
  Table,
  TableRow,
  Cell,
  HeaderCell,
  CellAlign,
]

/**
 * The schema shared by every parser, serializer, and editor.
 */
export const getSharedSchema: () => Schema = /* @__PURE__ */ once(() => {
  return Schema.define(SCHEMA_ELEMENTS)
})
