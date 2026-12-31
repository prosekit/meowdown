import {
  parseMarkdownAst,
  serializeMarkdownAst,
  walkMarkdownAst,
  type MarkdownDocument,
} from '@meowdown/markdown'
import { describe, expect, it } from 'vitest'
import { Leaf, Mark, Node, Plot, Schema } from 'wordgard/doc'

import { getNodeBuilders, getNodeBuildersForSchema } from '../extensions/schema.ts'
import {
  MEOWDOWN_SCHEMA_ELEMENTS,
  textToInlineLeaves,
  type MeowdownListParam,
} from '../schema/index.ts'

import { astToDoc } from './ast-to-pm.ts'
import { markdownToDoc } from './md-to-pm.ts'
import { docToAst } from './pm-to-ast.ts'
import { docToMarkdown } from './pm-to-md.ts'

function withoutPositions(document: MarkdownDocument): MarkdownDocument {
  for (const { node } of walkMarkdownAst(document)) {
    if ('position' in node) delete node.position
  }
  return document
}

describe('Markdown AST adapters', () => {
  it('uses the supplied schema for every node', () => {
    const schema = Schema.define(MEOWDOWN_SCHEMA_ELEMENTS)
    const doc = markdownToDoc('+ [X] **raw**\n\n  > quote\n', { schema })
    expect(doc.schema).toBe(schema)
    expect(docToMarkdown(doc)).toBe('+ [X] **raw**\n\n  > quote\n')
  })

  it('maps parsed AST attributes to the existing schema defaults', () => {
    const source = '---\nname: test\n---\n\n- [X] **raw**\n\n| a | b |\n| :-- | --: |\n| c | d |\n'
    const ast = parseMarkdownAst(source, { frontmatter: true })
    const doc = astToDoc(ast)
    expect(docToAst(doc)).toEqual(withoutPositions(ast))
    expect(docToMarkdown(doc, { frontmatter: true })).toBe(
      serializeMarkdownAst(ast, { frontmatter: true }),
    )
    // Child 0 is the frontmatter leaf; child 1 is the list item.
    const list = doc.content[1]
    expect(list.isPlot).toBe(true)
    if (list.isPlot) {
      expect(list.tag.param as MeowdownListParam).toMatchObject({
        kind: 'task',
        order: null,
        checked: true,
        collapsed: false,
        marker: '-',
        taskMarker: 'X',
        markerGap: 1,
      })
    }
  })

  it('retains text boundaries across marks without adding delimiters', () => {
    const strong = Mark.define('strong', { shape: { element: 'strong' } })
    const schema = Schema.define([...MEOWDOWN_SCHEMA_ELEMENTS, strong])
    const nodes = getNodeBuildersForSchema(schema)
    const first = Leaf.text('<di', [strong])
    const second = textToInlineLeaves('v>\n---')
    const doc = nodes.doc(nodes.blockquote(nodes.paragraph(first, ...second)))
    expect(docToMarkdown(doc)).toBe('> <div>\n---\n')
    const ast = docToAst(doc)
    expect(serializeMarkdownAst(ast)).toBe('> <div>\n---\n')
  })

  it('ignores inline atoms in paragraphs but retains their descendant text in tables', () => {
    const mention = Leaf.Type.define<string>('mention', {
      defaultParam: '',
      inline: true,
      toText: (node) => String(node.param),
      shape: { element: 'span' },
    })
    const schema = Schema.define([...MEOWDOWN_SCHEMA_ELEMENTS, mention])
    const nodes = getNodeBuildersForSchema(schema)
    const atom = mention.of('inside')
    expect(docToMarkdown(nodes.doc(nodes.paragraph(atom)))).toBe('\n')
    const table = nodes.table(nodes.tableRow(nodes.tableHeaderCell(null, atom)))
    expect(docToMarkdown(nodes.doc(table))).toBe('| inside |\n| --- |\n')
  })

  it('keeps unsupported blocks as boundaries between list runs', () => {
    const widget = Leaf.define('widget', {
      group: Node.Group.Content,
      shape: { element: 'div' },
    })
    const schema = Schema.define([...MEOWDOWN_SCHEMA_ELEMENTS, widget])
    const nodes = getNodeBuildersForSchema(schema)
    const doc = nodes.doc(
      nodes.list({}, nodes.paragraph('one')),
      widget,
      nodes.list({}, nodes.paragraph('two')),
    )
    expect(docToMarkdown(doc)).toBe('- one\n\n- two\n')
  })

  it('retains empty headings and containers created by the editor', () => {
    const nodes = getNodeBuilders()
    expect(docToMarkdown(nodes.doc(nodes.heading({ level: 2, setextUnderline: 3 })))).toBe('##\n')
    expect(docToMarkdown(nodes.doc(nodes.list({}, nodes.paragraph())))).toBe('-\n')
    expect(docToMarkdown(nodes.doc(nodes.blockquote(nodes.paragraph())))).toBe('>\n')
  })

  it('keeps a single empty paragraph for an empty document', () => {
    const nodes = getNodeBuilders()
    const doc = nodes.doc(nodes.paragraph())
    expect(docToMarkdown(doc)).toBe('\n')
    expect(doc.content.length).toBe(1)
    expect((doc.content[0] as Plot).content.length).toBe(0)
  })
})
