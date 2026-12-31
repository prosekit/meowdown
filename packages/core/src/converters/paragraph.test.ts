import { describe, expect, it } from 'vitest'
import { Schema } from 'wordgard/doc'

import { MEOWDOWN_SCHEMA_ELEMENTS } from '../schema/index.ts'

import { markdownToDoc } from './md-to-pm.ts'
import { docToParagraphMarkdown, paragraphMarkdownToDoc } from './paragraph.ts'

describe('paragraph content', () => {
  it('builds the paragraph with the supplied schema', () => {
    const schema = Schema.define(MEOWDOWN_SCHEMA_ELEMENTS)
    const doc = paragraphMarkdownToDoc('**raw**', schema)
    expect(doc.schema).toBe(schema)
    expect(docToParagraphMarkdown(doc)).toBe('**raw**')
  })

  it('keeps heading-looking content and marks inside one paragraph', () => {
    const doc = paragraphMarkdownToDoc('# literal\n**strong**')
    expect(doc.content.length).toBe(1)
    expect(doc.content[0].type.name).toBe('paragraph')
    expect(docToParagraphMarkdown(doc)).toBe('# literal\n**strong**')
  })

  it('flattens pasted blocks into paragraph content', () => {
    expect(docToParagraphMarkdown(markdownToDoc('# heading\n\n> **quote**\n\n- item'))).toBe(
      'heading\n**quote**\nitem',
    )
  })
})
