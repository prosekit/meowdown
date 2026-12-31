import { isMarkdownAstEqual, parseMarkdownAst, serializeMarkdownAst } from '@meowdown/markdown'
import { commonmark } from 'commonmark.json'
import { describe, expect, it } from 'vitest'
import { Leaf, Plot, Schema } from 'wordgard/doc'
import { Strong } from 'wordgard/types'

import {
  astToDoc,
  docToAst,
  docToMarkdown,
  docToParagraphMarkdown,
  markdownToDoc,
  paragraphMarkdownToDoc,
} from './converters.ts'
import {
  BlockHeaderCell,
  Blockquote,
  documentSchema,
  LineBreak,
  Paragraph,
  Table,
  TableRow,
} from './schema.ts'

describe('Wordgard Markdown conversion', () => {
  it('preserves every CommonMark example through the editor schema', () => {
    for (const [index, example] of commonmark.entries()) {
      const ast = parseMarkdownAst(example.markdown)
      const doc = astToDoc(ast)
      const label = 'Example ' + (index + 1)
      expect(isMarkdownAstEqual(ast, docToAst(doc)), label).toBe(true)
      expect(docToMarkdown(doc), label).toBe(serializeMarkdownAst(ast))
    }
  })

  it('preserves source syntax and nested blocks across a JSON reload', () => {
    const source = [
      '---',
      'name: 测试',
      '---',
      'Title',
      '=====',
      '',
      '+   [X] **task**',
      '    - child',
      '      - grandchild',
      '',
      '3) first',
      '4) second',
      '',
      '| l | c | r |',
      '| :-- | :-: | --: |',
      '| a | b | c |',
      '',
      '~~~~js',
      'let num = 1',
      '~~~~',
      '',
      '***',
      '',
      '<!-- note -->',
      '',
      '### heading ###',
      '',
    ].join('\n')
    const options = { frontmatter: true }
    const doc = markdownToDoc(source, options)
    const restored = documentSchema.docFromJSON(structuredClone(doc.toJSON()))
    expect(isMarkdownAstEqual(docToAst(restored), parseMarkdownAst(source, options))).toBe(true)
    expect(docToMarkdown(restored, options)).toBe(source)
  })

  it('preserves text boundaries without adding delimiters', () => {
    const schema = Schema.define([...documentSchema.elements, Strong])
    const paragraph = Paragraph.create([Leaf.text('<di', [Strong]), Leaf.text('v>\n---')])
    expect(docToMarkdown(schema.doc([Blockquote.create([paragraph])]))).toBe('> <div>\n---\n')
  })

  it('retains inline atom content only in a table', () => {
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

  it('keeps source and editor soft breaks', () => {
    const paragraph = Paragraph.create([Leaf.text('one'), LineBreak, Leaf.text('two\nthree')])
    expect(docToMarkdown(documentSchema.doc([paragraph]))).toBe('one\ntwo\nthree\n')
  })

  it('uses the caller schema for a literal paragraph and normalizes CRLF', () => {
    const schema = Schema.define(documentSchema.elements)
    const doc = paragraphMarkdownToDoc('# literal\r\n  \r\n**strong**', schema)
    expect(doc.schema).toBe(schema)
    expect(doc.content).toHaveLength(1)
    expect(doc.firstChild?.type).toBe(Paragraph.type)
    expect(docToParagraphMarkdown(doc)).toBe('# literal\n**strong**')
  })

  it('flattens nested textblocks into one paragraph', () => {
    expect(docToParagraphMarkdown(markdownToDoc('# heading\n\n> **quote**\n\n- item'))).toBe(
      'heading\n**quote**\nitem',
    )
  })
})
