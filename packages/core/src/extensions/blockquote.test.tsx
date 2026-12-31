import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

const pmRoot = page.locate('.ProseMirror')

function setupBlockquote(markdown = ''): Fixture {
  const fixture = setupFixture()
  const { editor } = fixture
  fixture.set(markdownToDoc(markdown, { nodes: editor.nodes }))
  return fixture
}

describe('blockquote', () => {
  it('creates a blockquote when typing "> "', async () => {
    using fixture = setupBlockquote()
    fixture.view.focus()
    await userEvent.keyboard('> hello')

    await expect.element(pmRoot.locate('blockquote')).toBeVisible()
    await expect.element(pmRoot.locate('blockquote')).toHaveTextContent('hello')
    expect(docToMarkdown(fixture.doc)).toBe('> hello\n')
  })

  it('creates a nested blockquote when typing "> " inside a blockquote', async () => {
    using fixture = setupBlockquote()
    fixture.view.focus()
    await userEvent.keyboard('> > nested')

    await expect.element(pmRoot.locate('blockquote blockquote')).toBeVisible()
    await expect.element(pmRoot.locate('blockquote blockquote')).toHaveTextContent('nested')
    expect(docToMarkdown(fixture.doc)).toBe('> > nested\n')
  })

  it('splits a paragraph inside a blockquote on Enter', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('first<a>'))))
    fixture.view.focus()

    await userEvent.keyboard('{Enter}second')

    await expect.element(pmRoot.locate('blockquote')).toBeVisible()
    expect(docToMarkdown(fixture.doc)).toBe('> first\n>\n> second\n')
  })

  it('lifts out of a blockquote on Backspace at the start', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('<a>quoted'))))
    fixture.view.focus()

    await userEvent.keyboard('{Backspace}')

    await expect.element(pmRoot.locate('blockquote')).not.toBeInTheDocument()
    expect(docToMarkdown(fixture.doc)).toBe('quoted\n')
  })

  it('round-trips single and nested blockquotes through markdown', () => {
    using fixture = setupBlockquote()
    const { editor } = fixture
    const markdown = '> outer\n>\n> > inner\n'

    const doc = markdownToDoc(markdown, { nodes: editor.nodes })
    expect(docToMarkdown(doc)).toBe(markdown)
  })
})
