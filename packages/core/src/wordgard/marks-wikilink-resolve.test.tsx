import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import type { EditorOptions } from '../wordgard.ts'

import { setupFixture, type Fixture } from './caret-fixture.ts'
import { docToMarkdown } from './converters.ts'
import { getTextblockDisplayText } from './inline-runs.ts'
import { resolveWikilinkAlias } from './marks-fixture.ts'
type WikilinkClickHandler = NonNullable<EditorOptions['onWikilinkClick']>
import type { WikilinkResolver } from './inline-parser.ts'

const editorRoot = page.locate('wg-content')
const label = editorRoot.getByTestId('wikilink')

// Splits `|` like a host would, then shows only the first ` // ` segment of a
// target that has no alias.
const resolveSubject: WikilinkResolver = (link) => {
  const alias = resolveWikilinkAlias(link)
  if (alias) return alias
  const [first] = link.target.split(' // ')
  return first === link.target ? undefined : { display: first }
}

function setup(
  markdown: string,
  options: { resolveWikilink?: WikilinkResolver } = { resolveWikilink: resolveSubject },
): Fixture {
  const fixture = setupFixture({ extensionOptions: { markMode: 'hide', ...options } })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(markdown)))
  return fixture
}

describe('wikilink resolver', () => {
  it('uses the bracketed text as the label and the target without a resolver', async () => {
    const onWikilinkClick = vi.fn<WikilinkClickHandler>()
    using fixture = setup('[[Note|My Note]]', {})
    fixture.editor.updateOptions({ markMode: 'hide', onWikilinkClick })
    await expect.element(label).toHaveTextContent('Note|My Note')
    await userEvent.click(label)
    expect(onWikilinkClick).toHaveBeenCalledWith(
      expect.objectContaining({ target: 'Note|My Note' }),
    )
  })

  it('renders the resolved display as the label', async () => {
    using fixture = setup('see [[Tim MacCaw // Dad]] here')
    void fixture
    await expect.element(label).toHaveTextContent('Tim MacCaw')
  })

  it('reports the resolved target on click', async () => {
    const onWikilinkClick = vi.fn<WikilinkClickHandler>()
    using fixture = setup('[[Tim MacCaw // Dad|Dad]]')
    fixture.editor.updateOptions({
      markMode: 'hide',
      resolveWikilink: resolveSubject,
      onWikilinkClick,
    })
    await expect.element(label).toHaveTextContent('Dad')
    await userEvent.click(label)
    expect(onWikilinkClick).toHaveBeenCalledWith(
      expect.objectContaining({ target: 'Tim MacCaw // Dad' }),
    )
  })

  it('feeds the resolved display into the display text', () => {
    using fixture = setup('see [[Tim MacCaw // Dad]] and [[Note|My Note]]')
    const paragraph = fixture.doc.content[0]
    if (!paragraph?.isPlot) throw new Error('Missing paragraph')
    expect(getTextblockDisplayText(paragraph, { resolveWikilink: resolveSubject })).toBe(
      'see Tim MacCaw and My Note',
    )
  })

  it('leaves the Markdown source untouched', () => {
    using fixture = setup('see [[Tim MacCaw // Dad|Dad]] here')
    expect(fixture.doc.textContent()).toBe('see [[Tim MacCaw // Dad|Dad]] here')
    expect(docToMarkdown(fixture.doc)).toBe('see [[Tim MacCaw // Dad|Dad]] here\n')
  })
})
