import '../style.css'

import '../testing/locator.ts'

import { Leaf, type Node, type Plot } from 'wordgard/doc'
import { GardSelection, Transaction } from 'wordgard/state'

import { mountEditor, type EditorOptions } from '../wordgard.ts'

import { getSelectionSnapshot } from './caret-fixture.ts'
import { inlineContent } from './converters.ts'
import {
  documentSchema,
  Paragraph,
  CodeBlock,
  CodeBlockLanguage,
  Heading,
  ListItem,
  type ListItemAttrs,
  Table,
  TableRow,
  BlockCell,
  BlockHeaderCell,
  Blockquote,
  HorizontalRule,
  RuleMarker,
  HTMLComment,
} from './schema.ts'

export { getSelectionSnapshot }

export interface SetupFixtureOptions {
  extensionOptions?: EditorOptions
  containerId?: string
}

const positions = new WeakMap<Plot, { anchor?: number; head?: number }>()

function textblock(tag: Plot.Tag, text = '') {
  const marks: { anchor?: number; head?: number } = {}
  const content = text.replaceAll(/<[ab]>/g, (marker: string, offset: number) => {
    const removed = marks.anchor != null || marks.head != null ? 3 : 0
    marks[marker === '<a>' ? 'anchor' : 'head'] = offset - removed
    return ''
  })
  const node = tag.create(
    tag.type === CodeBlock.type ? (content ? [Leaf.text(content)] : []) : inlineContent(content),
  )
  positions.set(node, marks)
  return node
}

export const nodes = {
  doc: (...children: Node[]) => documentSchema.doc(children),
  paragraph: (text = '') => textblock(Paragraph, text),
  heading: ({ level }: { level: number }, text: string) => textblock(Heading.of(level), text),
  codeBlock: (first: string | { language: string }, text = '') => {
    return typeof first === 'string'
      ? textblock(CodeBlock, first)
      : textblock(CodeBlock.withMarks([CodeBlockLanguage.of(first.language)]), text)
  },
  list: (attrs: Pick<ListItemAttrs, 'kind'> & Partial<ListItemAttrs>, ...children: Node[]) => {
    return ListItem.of({ checked: false, collapsed: false, ...attrs }).create(children)
  },
  blockquote: (...children: Node[]) => Blockquote.create(children),
  table: (...children: Node[]) => Table.create(children),
  tableRow: (...children: Node[]) => TableRow.create(children),
  tableCell: (...children: Node[]) => BlockCell.create(children),
  tableHeaderCell: (...children: Node[]) => BlockHeaderCell.create(children),
  horizontalRule: (attrs?: { marker: string }) => {
    return attrs ? HorizontalRule.withMarks([RuleMarker.of(attrs.marker)]) : HorizontalRule
  },
  htmlComment: ({ content }: { content: string }) => HTMLComment.of(content),
}

export function setupFixture({ extensionOptions = {}, containerId }: SetupFixtureOptions = {}) {
  const editor = mountEditor(document.body, extensionOptions)
  const view = editor.getEditor()
  if (containerId) view.contentDOM.id = containerId
  return {
    editor,
    view,
    n: nodes,
    dom: view.contentDOM,
    get state() {
      return view.state
    },
    get doc() {
      return view.state.doc
    },
    get selectionSnapshot() {
      return getSelectionSnapshot(view.state)
    },
    set(doc: Plot.Doc) {
      let anchor: number | undefined, head: number | undefined
      doc.iterate((node, pos) => {
        if (!node.isPlot || !node.isTextblock) return
        const marks = positions.get(node)
        if (marks?.anchor != null) anchor = pos + 1 + marks.anchor
        if (marks?.head != null) head = pos + 1 + marks.head
        return false
      })
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: doc.slice(0) },
        selection:
          anchor == null
            ? (context) => GardSelection.atStart(context)
            : GardSelection.range(anchor, head ?? anchor),
        annotations: Transaction.addToHistory.of(false),
      })
      view.flush()
    },
    selectNode(index: number) {
      const doc = view.state.doc
      const pos = doc.content.slice(0, index).reduce((size, node) => size + node.length, 0)
      view.dispatch({ selection: GardSelection.node(pos, doc.content[index]) })
    },
    [Symbol.dispose]() {
      editor.destroy()
    },
  }
}

export type Fixture = ReturnType<typeof setupFixture>
