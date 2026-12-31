import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { parse, serialize } from 'wordgard/doc'

import { nodes as n, setupFixture } from '../wordgard/blocks-fixture.ts'
import { documentSchema } from '../wordgard/schema.ts'

describe('soft line break', () => {
  it('preserves line breaks in the editor', () => {
    using fixture = setupFixture()
    fixture.set(n.doc(n.paragraph('a\nb')))
    expect(getComputedStyle(page.locate('wg-content').locate('p').element()).whiteSpace).toBe(
      'pre-wrap',
    )
  })

  it('keeps a soft line break through a DOM round-trip', () => {
    const doc = n.doc(n.list({ kind: 'bullet' }, n.paragraph('line one\nline two')))

    const dom = serialize(doc).toDOM()
    const container = document.createElement('div')
    container.appendChild(dom)

    const parsed = parse(documentSchema, container)
    expect(parsed.eq(doc)).toBe(true)
    expect(parsed.textContent()).toBe('line one\nline two')
  })
})
