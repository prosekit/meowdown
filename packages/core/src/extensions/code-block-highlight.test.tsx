import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { setupFixture } from '../testing/index.ts'

describe('defineCodeBlockSyntaxHighlight', () => {
  it('renders syntax token spans for a code block', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js' }, 'const answer = 42')))
    const selector = '.meowdown-content pre code span[style*="light-dark("]'
    const locator = page.locate(selector).first()
    await expect.element(locator, { timeout: 15000 }).toBeInTheDocument()
    const tokens = page.locate('.meowdown-content pre code span').elements()
    expect(tokens.map((token) => token.textContent)).toEqual(['const ', 'answer ', '= ', '42'])
  })

  it('does not crash on an unknown language and leaves the text intact', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'definitely-not-a-language' }, 'plain text here')))
    await expect.element(page.locate('.meowdown-content pre')).toHaveTextContent('plain text here')
  })
})
