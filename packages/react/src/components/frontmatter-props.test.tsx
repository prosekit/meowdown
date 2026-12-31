import '../testing/index.ts'

import dedent from 'dedent'
import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { MarkdownEditor } from './editor.tsx'
import { MarkdownView } from './markdown-view.tsx'
import type { EditorHandle } from './types.ts'

const pmRoot = page.locate('.meowdown-content')

const FRONTMATTER_DOC =
  dedent`
    ---
    title: My Note
    tags: [work]
    ---

    Hello world
  ` + '\n'

describe('frontmatter prop', () => {
  it('hides YAML frontmatter in MarkdownEditor and preserves it across edits', async () => {
    const handleRef = createRef<EditorHandle>()
    await render(
      <MarkdownEditor handleRef={handleRef} initialMarkdown={FRONTMATTER_DOC} frontmatter />,
    )

    await expect.element(pmRoot).toHaveTextContent('Hello world')
    expect(pmRoot.element().textContent).not.toContain('title: My Note')

    handleRef.current?.setSelection({ type: 'text', anchor: 12, head: 12 })
    handleRef.current?.focus()
    await userEvent.keyboard('!')

    expect(handleRef.current?.getMarkdown()).toBe(
      dedent`
        ---
        title: My Note
        tags: [work]
        ---

        Hello world!
      ` + '\n',
    )
  })

  it('keeps leading --- as document content when frontmatter is false in MarkdownEditor', async () => {
    const handleRef = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={handleRef}
        initialMarkdown={FRONTMATTER_DOC}
        frontmatter={false}
      />,
    )

    await expect.element(pmRoot).toContainHTML('title: My Note')
  })

  it('strips leading YAML frontmatter in MarkdownView when frontmatter is true', async () => {
    await render(
      <div data-testid="view-wrapper">
        <MarkdownView markdown={FRONTMATTER_DOC} frontmatter />
      </div>,
    )

    const wrapper = page.getByTestId('view-wrapper')
    await expect.element(wrapper).toHaveTextContent('Hello world')
    expect(wrapper.element().textContent).not.toContain('title: My Note')
  })

  it('renders leading YAML frontmatter as content in MarkdownView when frontmatter is false', async () => {
    await render(
      <div data-testid="view-wrapper">
        <MarkdownView markdown={FRONTMATTER_DOC} frontmatter={false} />
      </div>,
    )

    const wrapper = page.getByTestId('view-wrapper')
    await expect.element(wrapper).toContainHTML('title: My Note')
  })
})
