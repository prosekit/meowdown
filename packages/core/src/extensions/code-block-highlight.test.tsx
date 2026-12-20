import { formatHTML } from 'diffable-html-snapshot'
import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { setupFixture } from '../testing/index.ts'

describe('defineCodeBlockSyntaxHighlight', () => {
  it('renders syntax token spans for a code block', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js' }, 'const answer = 42')))
    const selector = '.ProseMirror pre code span[style*="--meowdown-code-"]'
    const locator = page.locate(selector).first()
    await expect.element(locator, { timeout: 15000 }).toBeInTheDocument()
    const code = page.locate('.ProseMirror pre code').element()
    expect(formatHTML(code.outerHTML)).toMatchInlineSnapshot(`
      "
      <code class="language-js">
        <span
          class="pierre-highlights"
          style="color: var(--meowdown-code-keyword);"
        >
          const
        </span>
        <span
          class="pierre-highlights"
          style="color: var(--meowdown-code-foreground);"
        >
          answer
        </span>
        <span
          class="pierre-highlights"
          style="color: var(--meowdown-code-foreground);"
        >
          =
        </span>
        <span
          class="pierre-highlights"
          style="color: var(--meowdown-code-constant);"
        >
          42
        </span>
      </code>
      "
    `)
  })

  it('does not crash on an unknown language and leaves the text intact', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'definitely-not-a-language' }, 'plain text here')))
    await expect.element(page.locate('.ProseMirror pre')).toHaveTextContent('plain text here')
  })
})
