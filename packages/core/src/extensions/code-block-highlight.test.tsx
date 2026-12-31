import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { setupCodeEditor } from '../wordgard/code-fixture.ts'

describe('defineCodeBlockSyntaxHighlight', () => {
  it('renders syntax token spans for a code block', async () => {
    using _fixture = setupCodeEditor('~~~js\nconst answer = 42\n~~~')
    const selector = 'wg-content pre span[style*="light-dark("]'
    const locator = page.locate(selector).first()
    await expect.element(locator, { timeout: 15000 }).toBeInTheDocument()
    const tokens = page.locate('wg-content pre span').elements()
    expect(tokens.map((token) => token.textContent)).toEqual(['const ', 'answer ', '= ', '42'])
  })

  it('does not crash on an unknown language and leaves the text intact', async () => {
    using _fixture = setupCodeEditor('~~~definitely-not-a-language\nplain text here\n~~~')
    await expect.element(page.locate('wg-content pre')).toHaveTextContent('plain text here')
  })
})
