import { describe, expect, it } from 'vitest'
import { Slice } from 'wordgard/doc'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { pasteHTML, setupFixture, type Fixture } from '../testing/index.ts'

import { serializeClipboardSlice } from './clipboard.ts'
import { getMarkMode } from './mark-mode-config.ts'

function serializeToClipboardHTML(fixture: Fixture, markdown: string): string {
  const { schema, wg } = fixture
  fixture.set(markdownToDoc(markdown, { schema }))
  const doc = wg.state.doc
  const slice = Slice.get(doc, 0, doc.length)
  return serializeClipboardSlice(schema, slice, getMarkMode(wg.state)).html
}

function roundTripThroughClipboard(fixture: Fixture, markdown: string): string {
  const html = serializeToClipboardHTML(fixture, markdown)
  const { n, wg } = fixture
  fixture.set(n.doc(n.paragraph()))
  pasteHTML(wg, html)
  return docToMarkdown(wg.state.doc)
}

describe('list clipboard serializer', () => {
  it('keeps the round task marker in the clipboard HTML', () => {
    using fixture = setupFixture()
    const html = serializeToClipboardHTML(fixture, '+ [ ] Task')
    expect(html).toContain('data-meowdown')
    expect(html).toContain('+ [ ] Task')
  })

  it('round-trips a round task', () => {
    using fixture = setupFixture()
    expect(roundTripThroughClipboard(fixture, '+ [ ] Task')).toBe('+ [ ] Task\n')
  })

  it('round-trips a checked round task', () => {
    using fixture = setupFixture()
    expect(roundTripThroughClipboard(fixture, '+ [x] Task')).toBe('+ [x] Task\n')
  })

  it('round-trips a star bullet', () => {
    using fixture = setupFixture()
    expect(roundTripThroughClipboard(fixture, '* item')).toBe('* item\n')
  })

  it('round-trips a parenthesis ordered item', () => {
    using fixture = setupFixture()
    expect(roundTripThroughClipboard(fixture, '3) item')).toBe('3) item\n')
  })

  it('round-trips an uppercase checked task', () => {
    using fixture = setupFixture()
    expect(roundTripThroughClipboard(fixture, '- [X] done')).toBe('- [X] done\n')
  })

  it('round-trips a wide marker gap', () => {
    using fixture = setupFixture()
    expect(roundTripThroughClipboard(fixture, '-   spaced')).toBe('-   spaced\n')
  })

  it('round-trips a square task unchanged', () => {
    using fixture = setupFixture()
    expect(roundTripThroughClipboard(fixture, '- [ ] Task')).toBe('- [ ] Task\n')
  })
})
