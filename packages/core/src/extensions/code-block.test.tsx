import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { parse, serialize } from 'wordgard/doc'

import { setupCodeEditor } from '../wordgard/code-fixture.ts'
import { markdownToDoc, docToMarkdown } from '../wordgard/converters.ts'
import { documentSchema, Paragraph } from '../wordgard/schema.ts'

describe('codeBlock attrs', () => {
  it.each([
    ['indented block', '    code\n'],
    ['tilde fence and length', '~~~~js\ncode\n~~~~\n'],
    ['dollar fence', '$$\nE=mc^2\n$$\n'],
    ['backtick fence length', '````js\ncode\n````\n'],
  ])('keeps the %s through a DOM round-trip', (_name, source) => {
    const original = markdownToDoc(source)
    const parsed = parse(documentSchema, serialize(original).toDOM())
    expect(parsed.eq(original)).toBe(true)
    expect(docToMarkdown(parsed)).toBe(source)
  })

  it('ignores malformed fence metadata', () => {
    const original = markdownToDoc('```js\ncode\n```')
    const dom = serialize(original).toDOM()
    dom.querySelector('pre')!.setAttribute('data-fence', '~')
    expect(parse(documentSchema, dom).eq(original)).toBe(true)
  })
})

describe('fence rules', () => {
  it.each([
    ['~~~{Enter}', '~~~'],
    ['~~~js{Enter}', '~~~js'],
    ['~~~ ', '~~~'],
    ['$${Enter}', '$$'],
  ])('creates a block from %s', async (keys, opening) => {
    using fixture = setupCodeEditor()
    await userEvent.keyboard(keys)
    expect(fixture.doc.eq(markdownToDoc(opening + '\n' + opening.slice(0, 3)))).toBe(true)
  })
  it('does not create a math block from `$$` inside other text', async () => {
    using fixture = setupCodeEditor('price $$', 8)
    await userEvent.keyboard('{Enter}')
    expect(fixture.doc.content[0].type).toBe(Paragraph.type)
  })
})

describe('typing over code block selections', () => {
  it.each([
    ['partial', 16, 'X2'],
    ['full', 17, 'X'],
  ] as const)('keeps the typed text over a %s selection', async (_name, end, expected) => {
    using fixture = setupCodeEditor('~~~js\nconst answer = 42\n~~~', 0, end)
    const tokens = page.locate('wg-content pre span[style*="light-dark("]')
    await expect.element(tokens.first(), { timeout: 15000 }).toBeInTheDocument()
    await userEvent.keyboard('X')
    await vi.waitFor(() => {
      expect(fixture.doc.eq(markdownToDoc('~~~js\n' + expected + '\n~~~'))).toBe(true)
    })
  })
})
