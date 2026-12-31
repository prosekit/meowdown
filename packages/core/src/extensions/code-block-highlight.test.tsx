import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { setupFixture } from '../testing/index.ts'

describe('defineCodeBlockSyntaxHighlight', () => {
  it('renders syntax token spans for a code block', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js' }, 'const answer = 42')))
    const selector = '.ProseMirror pre code span[style*="light-dark("]'
    const locator = page.locate(selector).first()
    await expect.element(locator, { timeout: 15000 }).toBeInTheDocument()
    const tokens = page.locate('.ProseMirror pre code span').elements()
    expect(tokens.map((token) => token.textContent)).toEqual(['const ', 'answer ', '= ', '42'])
  })

  it('does not crash on an unknown language and leaves the text intact', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'definitely-not-a-language' }, 'plain text here')))
    await expect.element(page.locate('.ProseMirror pre')).toHaveTextContent('plain text here')
  })

  it('highlights the code again when the language changes', async () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'definitely-not-a-language' }, 'const<a> answer')))
    await expect.element(page.locate('.ProseMirror pre')).toHaveTextContent('const answer')
    const tokens = page.locate('.ProseMirror pre code span[style*="light-dark("]')
    expect(tokens.elements()).toHaveLength(0)

    editor.commands.setCodeBlockAttrs({ language: 'js' })
    await expect.element(tokens.first(), { timeout: 15000 }).toHaveTextContent('const')

    editor.commands.setCodeBlockAttrs({ language: 'definitely-not-a-language' })
    await expect.element(tokens).not.toBeInTheDocument()
  })
})
