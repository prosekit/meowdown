import { describe, expect, it } from 'vitest'

import { getNodeName } from '../extensions/doc-json.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'

import { markdownToDoc } from './md-to-doc.ts'
import { docToParagraphMarkdown, paragraphMarkdownToDoc } from './paragraph.ts'

describe('paragraph content', () => {
  it('builds a document that an editor can load', () => {
    const { editor } = setupHeadlessFixture()
    const doc = paragraphMarkdownToDoc('**raw**')
    editor.setDoc(doc)
    expect(editor.doc).toBe(doc)
    expect(docToParagraphMarkdown(editor.doc)).toBe('**raw**')
  })

  it('keeps heading-looking content and marks inside one paragraph', () => {
    const doc = paragraphMarkdownToDoc('# literal\n**strong**')
    expect(doc.content.length).toBe(1)
    expect(getNodeName(doc.content[0])).toBe('paragraph')
    expect(docToParagraphMarkdown(doc)).toBe('# literal\n**strong**')
  })

  it('flattens pasted blocks into paragraph content', () => {
    expect(docToParagraphMarkdown(markdownToDoc('# heading\n\n> **quote**\n\n- item'))).toBe(
      'heading\n**quote**\nitem',
    )
  })
})
