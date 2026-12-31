import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

const editorRoot = page.locate('.meowdown-content')

function setupBlockquote(markdown = ''): Fixture {
  const fixture = setupFixture()
  fixture.set(markdownToDoc(markdown, { schema: fixture.schema }))
  return fixture
}

describe('blockquote', () => {
  it('creates a blockquote when typing "> "', async () => {
    using fixture = setupBlockquote()
    fixture.wg.focus()
    await userEvent.keyboard('> hello')

    await expect.element(editorRoot.locate('blockquote')).toBeVisible()
    await expect.element(editorRoot.locate('blockquote')).toHaveTextContent('hello')
    expect(docToMarkdown(fixture.doc)).toBe('> hello\n')
  })

  it('creates a nested blockquote when typing "> " inside a blockquote', async () => {
    using fixture = setupBlockquote()
    fixture.wg.focus()
    await userEvent.keyboard('> > nested')

    await expect.element(editorRoot.locate('blockquote blockquote')).toBeVisible()
    await expect.element(editorRoot.locate('blockquote blockquote')).toHaveTextContent('nested')
    expect(docToMarkdown(fixture.doc)).toBe('> > nested\n')
  })

  it('splits a paragraph inside a blockquote on Enter', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('first<a>'))))
    fixture.wg.focus()

    await userEvent.keyboard('{Enter}second')

    await expect.element(editorRoot.locate('blockquote')).toBeVisible()
    expect(docToMarkdown(fixture.doc)).toBe('> first\n>\n> second\n')
  })

  it('lifts out of a blockquote on Backspace at the start', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('<a>quoted'))))
    fixture.wg.focus()

    await userEvent.keyboard('{Backspace}')

    await expect.element(editorRoot.locate('blockquote')).not.toBeInTheDocument()
    expect(docToMarkdown(fixture.doc)).toBe('quoted\n')
  })

  it('round-trips single and nested blockquotes through markdown', () => {
    using fixture = setupBlockquote()
    const markdown = '> outer\n>\n> > inner\n'

    const doc = markdownToDoc(markdown, { schema: fixture.schema })
    expect(docToMarkdown(doc)).toBe(markdown)
  })
})
