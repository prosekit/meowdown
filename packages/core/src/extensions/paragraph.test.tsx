import { describe, expect, it } from 'vitest'
import { parse, serialize, type Plot } from 'wordgard/doc'

import { getPlotText } from '../schema/index.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'

describe('soft line break', () => {
  it('keeps a soft line break through a DOM round-trip', () => {
    const { schema, n } = setupHeadlessFixture()
    const doc = n.doc(n.list({ kind: 'bullet' }, n.paragraph('line one\nline two')))

    const dom = serialize(doc).toDOM(document)
    const container = document.createElement('div')
    container.appendChild(dom)

    const parsed = parse(schema, container)
    const list = parsed.content[0] as Plot
    expect(getPlotText(list.content[0] as Plot)).toBe('line one\nline two')
  })
})
