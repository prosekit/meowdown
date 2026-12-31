import {
  parseMarkdownAst,
  serializeMarkdownAst,
  walkMarkdownAst,
  type MarkdownDocument,
} from '@meowdown/markdown'
import { describe, expect, it } from 'vitest'
import { Schema, Leaf, Node, Plot, Elt } from 'wordgard/doc'
import { Strong } from 'wordgard/types'

import { astToDoc, docToAst, docToMarkdown, markdownToDoc } from '../wordgard/converters.ts'
import {
  documentSchema,
  Paragraph,
  Blockquote,
  ListItem,
  Table,
  TableRow,
  BlockHeaderCell,
  Heading,
  HeadingSyntax,
} from '../wordgard/schema.ts'

function withoutPositions(document: MarkdownDocument): MarkdownDocument {
  for (const { node } of walkMarkdownAst(document)) {
    if ('position' in node) delete node.position
  }
  return document
}

describe('Markdown AST adapters', () => {
  it('uses the supplied schema for every node', () => {
    const schema = Schema.define(documentSchema.elements)
    const doc = markdownToDoc('+ [X] **raw**\n\n  > quote\n', { schema })
    expect(doc.schema).toBe(schema)
    doc.iterate((node) => {
      schema.validate(node)
    })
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
    expect(doc.content[1].isPlot && doc.content[1].tag.param).toMatchObject({
      kind: 'task',
      order: undefined,
      checked: true,
      collapsed: false,
      marker: '-',
      taskMarker: 'X',
      markerGap: 1,
    })
  })

  it('retains text boundaries across marks without adding delimiters', () => {
    const schema = Schema.define([...documentSchema.elements, Strong])
    const doc = schema.doc([
      Blockquote.create([Paragraph.create([Leaf.text('<di', [Strong]), Leaf.text('v>\n---')])]),
    ])
    expect(docToMarkdown(doc)).toBe('> <div>\n---\n')
    expect(serializeMarkdownAst(docToAst(doc))).toBe('> <div>\n---\n')
  })

  it('ignores inline atoms in paragraphs but retains their descendant text in tables', () => {
    const mention = Plot.define('Mention', {
      inline: true,
      inlineContent: true,
      shape: { element: 'span', atom: true },
    })
    const schema = Schema.define([...documentSchema.elements, mention])
    const paragraph = Paragraph.create([mention.create([Leaf.text('inside')])])
    expect(docToMarkdown(schema.doc([paragraph]))).toBe('\n')
    const table = Table.create([TableRow.create([BlockHeaderCell.create([paragraph])])])
    expect(docToMarkdown(schema.doc([table]))).toBe('| inside |\n| --- |\n')
  })

  it('keeps unsupported blocks as boundaries between list runs', () => {
    const widget = Leaf.define('Widget', {
      group: Node.Group.Content,
      shape: { structure: Elt.mk('div') },
    })
    const schema = Schema.define([...documentSchema.elements, widget])
    const item = (text: string) => {
      return ListItem.of({ kind: 'bullet', checked: false, collapsed: false }).create([
        Paragraph.create([Leaf.text(text)]),
      ])
    }
    expect(docToMarkdown(schema.doc([item('one'), widget, item('two')]))).toBe('- one\n\n- two\n')
  })
  it('retains empty headings and containers created by the editor', () => {
    const heading = Heading.of(2, [HeadingSyntax.of({ setextUnderline: 3 })]).create([])
    expect(docToMarkdown(documentSchema.doc([heading]))).toBe('##\n')
    const list = ListItem.of({ kind: 'bullet', checked: false, collapsed: false }).create([
      Paragraph.create([]),
    ])
    expect(docToMarkdown(documentSchema.doc([list]))).toBe('-\n')
    expect(docToMarkdown(Table.create([]))).toBe('\n')
    expect(docToMarkdown(Table.create([TableRow.create([])]))).toBe('\n')
  })

  it('keeps the heading prefix when an inline atom emits no text', () => {
    const mention = Leaf.define('Mention', { inline: true, shape: { structure: Elt.mk('span') } })
    const schema = Schema.define([...documentSchema.elements, mention])
    const heading = Heading.of(2, [HeadingSyntax.of({ setextUnderline: 3 })]).create([mention])
    expect(docToMarkdown(schema.doc([heading]))).toBe('\n---\n')
  })
})
