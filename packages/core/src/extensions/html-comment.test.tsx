import { describe, expect, it } from 'vitest'
import { parse, serialize } from 'wordgard/doc'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import type { MeowdownHTMLCommentParam } from '../schema/index.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'
import { setupFixture } from '../testing/index.ts'

describe('html comment node', () => {
  it('serializes to a hidden element and recovers its content from the DOM', () => {
    const { schema, n } = setupHeadlessFixture()
    const doc = n.doc(n.htmlComment({ content: '<!-- marker -->' }))

    const dom = serialize(doc).toDOM(document)
    const container = document.createElement('div')
    container.appendChild(dom)

    const element = container.querySelector<HTMLElement>('[data-html-comment]')
    expect(element).not.toBeNull()
    expect(element?.style.display).toBe('none')

    const parsed = parse(schema, container)
    const first = parsed.content[0]
    expect(first.type.name).toBe('htmlComment')
    expect(first.isLeaf && (first.param as MeowdownHTMLCommentParam).content).toBe(
      '<!-- marker -->',
    )
  })
})

describe('html comment in a mounted editor', () => {
  it('renders the comment invisibly without spilling into the visible text', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.paragraph('before'),
        n.htmlComment({ content: '<!-- reflect-capture-page-text:start -->' }),
        n.paragraph('after'),
      ),
    )

    const element = fixture.dom.querySelector<HTMLElement>('[data-html-comment]')
    expect(element).not.toBeNull()
    expect(getComputedStyle(element as HTMLElement).display).toBe('none')
    expect(element?.getAttribute('spellcheck')).toBe('false')
    // The raw comment must not read as body text in the editor.
    expect(fixture.dom.textContent).not.toContain('reflect-capture-page-text')
    expect(fixture.dom.textContent).toContain('before')
    expect(fixture.dom.textContent).toContain('after')
  })

  it('keeps the comment in the document so it round-trips to markdown', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.htmlComment({ content: '<!-- start -->' }),
        n.paragraph('body text'),
        n.htmlComment({ content: '<!-- end -->' }),
      ),
    )

    expect(docToMarkdown(fixture.doc)).toBe('<!-- start -->\n\nbody text\n\n<!-- end -->\n')
  })

  it('steps the caret past the hidden comment without error', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.paragraph('first<a>'),
        n.htmlComment({ content: '<!-- between -->' }),
        n.paragraph('second'),
      ),
    )
    fixture.view.focus()
    // Arrow-down across the invisible node lands in the next paragraph; the
    // comment survives, proving navigation neither crashes nor drops it.
    const { userEvent } = await import('vitest/browser')
    await userEvent.keyboard('{ArrowDown}{ArrowDown}')

    expect(docToMarkdown(fixture.doc)).toBe('first\n\n<!-- between -->\n\nsecond\n')
  })
})
