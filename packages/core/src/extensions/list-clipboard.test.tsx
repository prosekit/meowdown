import { describe, expect, it } from 'vitest'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { markdownToDoc } from '../converters/md-to-doc.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

import { serializeClipboardRange } from './clipboard.ts'

function serializeToClipboardHTML(fixture: Fixture, markdown: string): string {
  const { editor } = fixture
  fixture.set(markdownToDoc(markdown, { nodes: editor.nodes }))
  return serializeClipboardRange(fixture.view.state, 0, fixture.view.state.doc.length).html
}

function roundTripThroughClipboard(fixture: Fixture, markdown: string): string {
  const html = serializeToClipboardHTML(fixture, markdown)
  const { n } = fixture
  fixture.set(n.doc(n.paragraph()))
  fixture.view.paste(html)
  return docToMarkdown(fixture.view.state.doc)
}

describe('list clipboard serializer', () => {
  it('keeps the round task marker in the clipboard HTML', () => {
    using fixture = setupFixture()
    const html = serializeToClipboardHTML(fixture, '+ [ ] Task')
    expect(html).toContain('data-pm-slice')
    expect(html).toContain('data-list-kind="task"')
    expect(html).toContain('data-list-marker="+"')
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
