import { describe, expect, it } from 'vitest'
import { parse, serialize, type Plot } from 'wordgard/doc'

import { setupHeadlessFixture } from '../testing/headless.ts'

import { Paragraph } from './schema.ts'

function setupEditor() {
  const { editor, schema, n } = setupHeadlessFixture()
  const reparse = (doc: Plot.Doc) => {
    const container = document.createElement('div')
    container.append(serialize(doc).toDOM())
    return parse(schema, container, { ruleSet: editor.state.parseRules })
  }
  return { editor, schema, n, reparse }
}

describe('soft line break', () => {
  it('preserves whitespace', () => {
    expect(Paragraph.type.preserveWhitespace).toBe(true)
  })

  it('keeps a soft line break through a DOM round-trip', () => {
    const { n, reparse } = setupEditor()
    const doc = n.doc(n.list({ kind: 'bullet' }, n.paragraph('line one\nline two')))

    const parsed = reparse(doc)
    expect((parsed.content[0] as Plot).textContent()).toBe('line one\nline two')
  })
})
