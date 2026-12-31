import { describe, expect, it } from 'vitest'
import { Leaf } from 'wordgard/doc'

import { getInlineRuns } from '../wordgard/inline-runs.ts'
import { Paragraph, documentSchema } from '../wordgard/schema.ts'
describe('Wordgard node types', () => {
  it('builds a node from the shared schema', () => {
    const paragraph = Paragraph.create([Leaf.text('hello')])
    expect(documentSchema.nodes).toContain(paragraph.type)
    expect(paragraph.textContent()).toBe('hello')
  })
  it('reuses the schema paragraph tag', () => {
    expect(Paragraph.create().tag).toBe(Paragraph.create().tag)
  })
})
describe('Markdown marks', () => {
  it('applies a strong mark to the text between delimiters', () => {
    const paragraph = Paragraph.create([Leaf.text('**bold**')])
    const runs = getInlineRuns(paragraph)
    expect(
      runs.some(({ from, to, mark }) => mark.name === 'mdStrong' && from <= 2 && to >= 6),
    ).toBe(true)
  })
  it('memoizes the inline marks for a paragraph', () => {
    const paragraph = Paragraph.create([Leaf.text('**bold**')])
    expect(getInlineRuns(paragraph)).toBe(getInlineRuns(paragraph))
  })
})
