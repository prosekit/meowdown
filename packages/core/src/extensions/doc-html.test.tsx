import { describe, expect, it } from 'vitest'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { markdownToDoc } from '../converters/md-to-doc.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'

import { docFromHTML, docToHTML } from './doc-html.ts'

const MARKDOWN = `# Title

foo  **bar** [link](https://example.com)
soft line

- [x] done

  - nested

> quote

\`\`\`js
let x = 1

  x++
\`\`\`

| a | b |
| --- | :-: |
| 1 | *2* |

---
`

describe('docToHTML', () => {
  it('renders semantic HTML', () => {
    const fixture = setupHeadlessFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('foo **bar**')))
    expect(docToHTML(fixture.state)).toBe(
      '<div><p data-md="foo **bar**" data-meowdown="">foo <strong>bar</strong></p></div>',
    )
  })

  it('round-trips a document', () => {
    const fixture = setupHeadlessFixture()
    fixture.set(markdownToDoc(MARKDOWN))
    const doc = docFromHTML(docToHTML(fixture.state))
    expect(docToMarkdown(doc)).toBe(docToMarkdown(fixture.doc))
  })
})

describe('docFromHTML', () => {
  it('skips the white space between blocks', () => {
    const doc = docFromHTML('<h1>foo</h1>\n\n<blockquote>\n  <p>bar</p>\n</blockquote>\n')
    expect(docToMarkdown(doc)).toBe('# foo\n\n> bar\n')
  })

  it('reads the children of an element', () => {
    const element = document.createElement('div')
    element.innerHTML = '<p>foo</p><p>bar</p>'
    expect(docToMarkdown(docFromHTML(element))).toBe('foo\n\nbar\n')
    expect(element.children).toHaveLength(2)
  })
})
