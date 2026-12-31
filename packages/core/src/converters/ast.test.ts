import {
  parseMarkdownAst,
  serializeMarkdownAst,
  walkMarkdownAst,
  type MarkdownDocument,
} from '@meowdown/markdown'
import { describe, expect, it } from 'vitest'
import { Leaf, Node, Plot, Schema } from 'wordgard/doc'
import { Strong } from 'wordgard/types'

import { getNodeBuilders } from '../extensions/builders.ts'
import { getNodeAttrs } from '../extensions/doc-json.ts'
import { SCHEMA_ELEMENTS } from '../extensions/schema.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'

import { astToDoc } from './ast-to-doc.ts'
import { docToAst } from './doc-to-ast.ts'
import { docToMarkdown } from './doc-to-md.ts'
import { markdownToDoc } from './md-to-doc.ts'

const n = getNodeBuilders()

function withoutPositions(document: MarkdownDocument): MarkdownDocument {
  for (const { node } of walkMarkdownAst(document)) {
    if ('position' in node) delete node.position
  }
  return document
}

describe('Markdown AST adapters', () => {
  it('builds a document that an editor can load', () => {
    const { editor } = setupHeadlessFixture()
    const doc = markdownToDoc('+ [X] **raw**\n\n  > quote\n')
    editor.setDoc(doc)
    expect(editor.doc).toBe(doc)
    expect(docToMarkdown(editor.doc)).toBe('+ [X] **raw**\n\n  > quote\n')
  })

  it('maps parsed AST attributes to the existing schema defaults', () => {
    const source = '---\nname: test\n---\n\n- [X] **raw**\n\n| a | b |\n| :-- | --: |\n| c | d |\n'
    const ast = parseMarkdownAst(source, { frontmatter: true })
    const doc = astToDoc(ast) as Plot.Doc
    expect(docToAst(doc)).toEqual(withoutPositions(ast))
    expect(docToMarkdown(doc, { frontmatter: true })).toBe(
      serializeMarkdownAst(ast, { frontmatter: true }),
    )
    expect(getNodeAttrs(doc.content[0])).toMatchObject({
      kind: 'task',
      order: null,
      checked: true,
      collapsed: false,
      marker: '-',
      taskMarker: 'X',
      markerGap: 1,
    })
  })

  // TODO: `docToAst` reads a textblock as one string, because the editor schema has
  // no text marks and no inline atoms. Delete this test if that stays true.
  it.fails('retains text boundaries across marks without adding delimiters', () => {
    const schema = Schema.define([...SCHEMA_ELEMENTS, Strong])
    const doc = schema.doc([n.blockquote(n.paragraph(Leaf.text('<di', [Strong]), 'v>\n---'))])
    expect(docToMarkdown(doc)).toBe('> <div>\n---\n')
    const ast = docToAst(doc)
    expect(serializeMarkdownAst(ast)).toBe('> <div>\n---\n')
  })

  // TODO: `docToAst` reads a textblock as one string, because the editor schema has
  // no text marks and no inline atoms. Delete this test if that stays true.
  it.fails('ignores inline atoms in paragraphs', () => {
    const Mention = Plot.define('mention', {
      inline: true,
      group: Node.Group.Inline,
      inlineContent: [Leaf.Text],
      shape: { element: 'span', atom: true },
    })
    const schema = Schema.define([...SCHEMA_ELEMENTS, Mention])
    const atom = Mention.create([Leaf.text('inside')])
    expect(docToMarkdown(schema.doc([n.paragraph(atom)]))).toBe('\n')
  })

  it('retains the descendant text of inline atoms in tables', () => {
    const Mention = Plot.define('mention', {
      inline: true,
      group: Node.Group.Inline,
      inlineContent: [Leaf.Text],
      shape: { element: 'span', atom: true },
    })
    const schema = Schema.define([...SCHEMA_ELEMENTS, Mention])
    const atom = Mention.create([Leaf.text('inside')])
    const table = n.table(n.tableRow(n.tableHeaderCell(atom)))
    expect(docToMarkdown(schema.doc([table]))).toBe('| inside |\n| --- |\n')
  })

  it('keeps unsupported blocks as boundaries between list runs', () => {
    const Widget = Leaf.define('widget', { group: Node.Group.Content, shape: { element: 'div' } })
    const schema = Schema.define([...SCHEMA_ELEMENTS, Widget])
    const doc = schema.doc([n.list(n.paragraph('one')), Widget, n.list(n.paragraph('two'))])
    expect(docToMarkdown(doc)).toBe('- one\n\n- two\n')
  })

  it('retains empty headings and containers created by the editor', () => {
    expect(docToMarkdown(n.doc(n.heading({ level: 2, setextUnderline: 3 })))).toBe('##\n')
    expect(docToMarkdown(n.doc(n.list()))).toBe('-\n')
    expect(docToMarkdown(n.table())).toBe('\n')
    expect(docToMarkdown(n.table(n.tableRow()))).toBe('\n')
  })

  // TODO: `docToAst` reads a textblock as one string, because the editor schema has
  // no text marks and no inline atoms. Delete this test if that stays true.
  it.fails('keeps the heading prefix when an inline atom emits no text', () => {
    const Mention = Leaf.define('mention', {
      inline: true,
      group: Node.Group.Inline,
      shape: { element: 'span' },
    })
    const schema = Schema.define([...SCHEMA_ELEMENTS, Mention])
    const heading = n.heading({ level: 2, setextUnderline: 3 }, Mention)
    expect(docToMarkdown(schema.doc([heading]))).toBe('\n---\n')
  })
})
