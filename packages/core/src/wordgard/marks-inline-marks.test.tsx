import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { setupFixture, type Fixture } from './caret-fixture.ts'
import { MARK_NAMES, parseInlineRuns } from './inline-parser.ts'
describe('inline-marks', () => {
  it('produces exactly MARK_NAMES across inline syntax', () => {
    const runs = parseInlineRuns(
      '[[Note]] ![x](pic.png) ![[docs/report.pdf|Quarterly]] $x$ *a* **b** `code` [abc](url "title") ~~del~~ ==hi== #tag',
      { resolveWikiEmbed: () => ({ kind: 'file' }) },
    )
    expect(
      [...new Set(runs.flatMap(([, , marks]) => marks.map((mark) => mark.name)))].sort(),
    ).toEqual([...MARK_NAMES].sort())
  })
  it('ranks the pack mark outermost of all, so it wraps the whole unit', () => {
    const runs = parseInlineRuns('![x](pic.png)')
    expect(runs.length).toBeGreaterThan(0)
    for (const [, , marks] of runs)
      expect(marks.slice(0, 2).map((mark) => mark.name)).toEqual(['mdPack', 'mdImage'])
  })
})
describe('inline mark spellcheck exemption', () => {
  const editorRoot = page.locate('wg-content')

  // An editor showing one paragraph in show mode, so inline source is visible.
  function setup(text: string): Fixture {
    const fixture = setupFixture({ extensionOptions: { markMode: 'show' } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph(text)))
    return fixture
  }

  it('renders inline code with spellcheck off', async () => {
    using fixture = setup('a `raw code` b')
    void fixture
    const inlineCode = editorRoot.locate('code')
    await expect.element(inlineCode).toHaveAttribute('spellcheck', 'false')
    await expect.element(inlineCode).toHaveAttribute('autocorrect', 'off')
    await expect.element(inlineCode).toHaveAttribute('autocapitalize', 'off')
    await expect.element(inlineCode).toHaveAttribute('writingsuggestions', 'false')
    expect(inlineCode.element()).toHaveProperty('spellcheck', false)
  })

  it('renders the link destination with spellcheck off', async () => {
    using fixture = setup('[label](https://example.com)')
    void fixture
    const uri = editorRoot.getByText('https://example.com')
    await expect.element(uri).toHaveAttribute('spellcheck', 'false')
    expect(uri.element()).toHaveProperty('spellcheck', false)
  })
})
