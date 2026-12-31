import { describe, expect, it } from 'vitest'
import { Schema } from 'wordgard/doc'

import {
  markdownToDoc,
  docToParagraphMarkdown,
  paragraphMarkdownToDoc,
} from '../wordgard/converters.ts'
import { documentSchema, Paragraph } from '../wordgard/schema.ts'

describe('paragraph content', () => {
  it('builds the paragraph with the supplied schema', () => {
    const schema = Schema.define(documentSchema.elements)
    const doc = paragraphMarkdownToDoc('**raw**', schema)
    expect(doc.schema).toBe(schema)
    expect(doc.firstChild?.type).toBe(Paragraph.type)
    expect(docToParagraphMarkdown(doc)).toBe('**raw**')
  })

  it('keeps heading-looking content and marks inside one paragraph', () => {
    const doc = paragraphMarkdownToDoc('# literal\n**strong**')
    expect(doc.content.length).toBe(1)
    expect(doc.firstChild?.type).toBe(Paragraph.type)
    expect(docToParagraphMarkdown(doc)).toBe('# literal\n**strong**')
  })

  it('flattens pasted blocks into paragraph content', () => {
    expect(docToParagraphMarkdown(markdownToDoc('# heading\n\n> **quote**\n\n- item'))).toBe(
      'heading\n**quote**\nitem',
    )
  })
})
