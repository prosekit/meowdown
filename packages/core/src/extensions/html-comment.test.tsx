import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { parse, serialize } from 'wordgard/doc'

import { nodes as n, setupFixture } from '../wordgard/blocks-fixture.ts'
import { docToMarkdown } from '../wordgard/converters.ts'
import { documentSchema, HTMLComment } from '../wordgard/schema.ts'

describe('html comment node', () => {
  it('serializes to a hidden element and recovers its content from the DOM', () => {
    const doc = n.doc(n.htmlComment({ content: '<!-- marker -->' }))

    const dom = serialize(doc).toDOM()
    const container = document.createElement('div')
    container.appendChild(dom)

    const element = container.querySelector<HTMLElement>('[data-html-comment]')
    expect(element).not.toBeNull()
    expect(element?.style.display).toBe('none')

    const parsed = parse(documentSchema, container)
    const comment = parsed.content[0]
    expect(comment.type).toBe(HTMLComment)
    expect(comment.isLeaf && comment.is(HTMLComment) && comment.param).toBe('<!-- marker -->')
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

    const element = page.locate('wg-content').locate('[data-html-comment]').element()
    expect(element).not.toBeNull()
    expect(getComputedStyle(element).display).toBe('none')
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
