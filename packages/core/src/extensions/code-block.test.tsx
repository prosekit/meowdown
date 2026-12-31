import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { parse, serialize, type Plot } from 'wordgard/doc'

import type { MeowdownCodeBlockParam } from '../schema/index.ts'
import { setupFixture } from '../testing/index.ts'

describe('codeBlock attrs', () => {
  it('keeps `fenceStyle` and `fenceLength` through a DOM round-trip', () => {
    using fixture = setupFixture()
    const { schema, n } = fixture
    const doc = n.doc(n.codeBlock({ language: 'js', fenceStyle: 'tilde', fenceLength: 4 }, 'code'))

    const dom = serialize(doc).toDOM(document)
    const container = document.createElement('div')
    container.appendChild(dom)

    const parsed = parse(schema, container)
    expect((parsed.content[0] as Plot).tag.param as MeowdownCodeBlockParam).toMatchObject({
      language: 'js',
      fenceStyle: 'tilde',
      fenceLength: 4,
    })
  })
})

describe('tilde fence rules', () => {
  it('creates a tilde code block from `~~~` and Enter', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.keyboard('~~~')
    await userEvent.keyboard('{Enter}')
    const expected = n.doc(n.codeBlock({ language: '', fenceStyle: 'tilde' }))
    expect(fixture.doc.eq(expected)).toBe(true)
  })

  it('creates a tilde code block with a language from `~~~js` and Enter', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.keyboard('~~~js')
    await userEvent.keyboard('{Enter}')
    const expected = n.doc(n.codeBlock({ language: 'js', fenceStyle: 'tilde' }))
    expect(fixture.doc.eq(expected)).toBe(true)
  })

  it('creates a tilde code block from `~~~` and Space', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.keyboard('~~~ ')
    const expected = n.doc(n.codeBlock({ language: '', fenceStyle: 'tilde' }))
    expect(fixture.doc.eq(expected)).toBe(true)
  })
})

describe('dollar fence rules', () => {
  it('keeps `fenceStyle: dollar` through a DOM round-trip', () => {
    using fixture = setupFixture()
    const { schema, n } = fixture
    const doc = n.doc(n.codeBlock({ language: 'math', fenceStyle: 'dollar' }, 'E=mc^2'))

    const dom = serialize(doc).toDOM(document)
    const container = document.createElement('div')
    container.appendChild(dom)

    const parsed = parse(schema, container)
    expect((parsed.content[0] as Plot).tag.param as MeowdownCodeBlockParam).toMatchObject({
      language: 'math',
      fenceStyle: 'dollar',
      fenceLength: null,
    })
  })

  it('creates a math block from `$$` and Enter', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.keyboard('$$')
    await userEvent.keyboard('{Enter}')
    const expected = n.doc(n.codeBlock({ language: 'math', fenceStyle: 'dollar' }))
    expect(fixture.doc.eq(expected)).toBe(true)
  })

  it('does not create a math block from `$$` inside other text', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('price $$<a>')))
    fixture.view.focus()
    await userEvent.keyboard('{Enter}')
    expect(fixture.doc.content[0].type.name).toBe('paragraph')
  })
})

const codeTokens = page.locate('.meowdown-content pre code span[style*="light-dark("]')

describe('typing over code block selections', () => {
  it('keeps the typed text over a partial selection', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js' }, '<a>const answer = 4<b>2')))
    // The bug only triggers once highlight token spans wrap the code text.
    await expect.element(codeTokens.first(), { timeout: 15000 }).toBeInTheDocument()
    fixture.view.focus()
    await userEvent.keyboard('X')
    const expected = n.doc(n.codeBlock({ language: 'js' }, 'X2'))
    await vi.waitFor(() => {
      expect(fixture.doc.eq(expected)).toBe(true)
    })
  })

  it('keeps the typed text over the full code text', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js' }, '<a>const answer = 42<b>')))
    // The bug only triggers once highlight token spans wrap the code text.
    await expect.element(codeTokens.first(), { timeout: 15000 }).toBeInTheDocument()
    fixture.view.focus()
    await userEvent.keyboard('X')
    const expected = n.doc(n.codeBlock({ language: 'js' }, 'X'))
    await vi.waitFor(() => {
      expect(fixture.doc.eq(expected)).toBe(true)
    })
  })
})
