import { DOMParser, DOMSerializer } from '@prosekit/pm/model'
import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

describe('codeBlock attrs', () => {
  it('keeps `fenceStyle` and `fenceLength` through a DOM round-trip', () => {
    using fixture = setupFixture()
    const { schema, n } = fixture
    const doc = n.doc(n.codeBlock({ language: 'js', fenceStyle: 'tilde', fenceLength: 4 }, 'code'))

    const dom = DOMSerializer.fromSchema(schema).serializeFragment(doc.content)
    const container = document.createElement('div')
    container.appendChild(dom)

    const parsed = DOMParser.fromSchema(schema).parse(container)
    expect(parsed.child(0).attrs).toMatchObject({
      language: 'js',
      fenceStyle: 'tilde',
      fenceLength: 4,
    })
  })
})

describe('tilde fence rules', () => {
  it('creates a tilde code block from `~~~` and Enter', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.keyboard('~~~')
    await userEvent.keyboard('{Enter}')
    const expected = n.doc(n.codeBlock({ language: '', fenceStyle: 'tilde' }))
    expect(fixture.doc.eq(expected)).toBe(true)
  })

  it('creates a tilde code block with a language from `~~~js` and Enter', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.keyboard('~~~js')
    await userEvent.keyboard('{Enter}')
    const expected = n.doc(n.codeBlock({ language: 'js', fenceStyle: 'tilde' }))
    expect(fixture.doc.eq(expected)).toBe(true)
  })

  it('creates a tilde code block from `~~~` and Space', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.keyboard('~~~ ')
    const expected = n.doc(n.codeBlock({ language: '', fenceStyle: 'tilde' }))
    expect(fixture.doc.eq(expected)).toBe(true)
  })
})

describe('dollar fence rules', () => {
  it('keeps `fenceStyle: dollar` through a DOM round-trip', () => {
    using fixture = setupFixture()
    const { schema, n } = fixture
    const doc = n.doc(n.codeBlock({ language: 'math', fenceStyle: 'dollar' }, 'E=mc^2'))

    const dom = DOMSerializer.fromSchema(schema).serializeFragment(doc.content)
    const container = document.createElement('div')
    container.appendChild(dom)

    const parsed = DOMParser.fromSchema(schema).parse(container)
    expect(parsed.child(0).attrs).toMatchObject({
      language: 'math',
      fenceStyle: 'dollar',
      fenceLength: null,
    })
  })

  it('creates a math block from `$$` and Enter', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.keyboard('$$')
    await userEvent.keyboard('{Enter}')
    const expected = n.doc(n.codeBlock({ language: 'math', fenceStyle: 'dollar' }))
    expect(fixture.doc.eq(expected)).toBe(true)
  })

  it('does not create a math block from `$$` inside other text', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('price $$<a>')))
    fixture.view.focus()
    await userEvent.keyboard('{Enter}')
    expect(fixture.doc.child(0).type.name).toBe('paragraph')
  })
})

const codeTokens = page.locate('.ProseMirror pre code span[style*="light-dark("]')

describe('typing over code block selections', () => {
  it('keeps the typed text over a partial selection', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js' }, '<a>const answer = 4<b>2')))
    // The bug only triggers once highlight token spans wrap the code text.
    await expect.element(codeTokens.first(), { timeout: 15000 }).toBeInTheDocument()
    fixture.view.focus()
    await userEvent.keyboard('X')
    const expected = n.doc(n.codeBlock({ language: 'js' }, 'X2'))
    await vi.waitFor(() => {
      expect(fixture.doc.eq(expected)).toBe(true)
    })
  })

  it('keeps the typed text over the full code text', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js' }, '<a>const answer = 42<b>')))
    // The bug only triggers once highlight token spans wrap the code text.
    await expect.element(codeTokens.first(), { timeout: 15000 }).toBeInTheDocument()
    fixture.view.focus()
    await userEvent.keyboard('X')
    const expected = n.doc(n.codeBlock({ language: 'js' }, 'X'))
    await vi.waitFor(() => {
      expect(fixture.doc.eq(expected)).toBe(true)
    })
  })
})

describe('backtick fence rules', () => {
  function setupCaret(text = '<a>'): Fixture {
    const fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph(text)))
    fixture.view.focus()
    return fixture
  }

  it('creates a code block from ``` and Enter', async () => {
    using fixture = setupCaret()
    await userEvent.keyboard('```')
    await userEvent.keyboard('{Enter}x')
    expect(docToMarkdown(fixture.doc)).toBe('```\nx\n```\n')
  })

  it('creates a code block with a language from ```js and Enter', async () => {
    using fixture = setupCaret()
    await userEvent.keyboard('```js')
    await userEvent.keyboard('{Enter}x')
    expect(docToMarkdown(fixture.doc)).toBe('```js\nx\n```\n')
  })

  it('creates a code block from ``` and Space', async () => {
    using fixture = setupCaret()
    await userEvent.keyboard('``` x')
    expect(docToMarkdown(fixture.doc)).toBe('```\nx\n```\n')
  })

  it('creates a code block with a language from ```js and Space', async () => {
    using fixture = setupCaret()
    await userEvent.keyboard('```js x')
    expect(docToMarkdown(fixture.doc)).toBe('```js\nx\n```\n')
  })

  it('creates a tilde code block with a language from ~~~js and Space', async () => {
    using fixture = setupCaret()
    await userEvent.keyboard('~~~js x')
    expect(docToMarkdown(fixture.doc)).toBe('~~~js\nx\n~~~\n')
  })

  it('restores the typed fence on undo after Space', async () => {
    using fixture = setupCaret('```js<a>')
    await userEvent.keyboard(' ')
    expect(docToMarkdown(fixture.doc)).toBe('```js\n```\n')
    fixture.editor.commands.undo()
    expect(fixture.doc.toString()).toBe('doc(paragraph("```js"))')
  })

  it('restores the typed fence on undo after Enter', async () => {
    using fixture = setupCaret('```js<a>')
    await userEvent.keyboard('{Enter}')
    expect(docToMarkdown(fixture.doc)).toBe('```js\n```\n')
    fixture.editor.commands.undo()
    expect(fixture.doc.toString()).toBe('doc(paragraph("```js"))')
  })
})

describe('fence rules in a single paragraph', () => {
  function setupSingleParagraph(): Fixture {
    const fixture = setupFixture({ extensionOptions: { singleParagraph: true } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    return fixture
  }

  it('leaves a backtick fence as text on Enter', async () => {
    using fixture = setupSingleParagraph()
    await userEvent.keyboard('```js')
    await userEvent.keyboard('{Enter}x')
    expect(fixture.doc.toString()).toBe('doc(paragraph("```js\\nx"))')
  })

  it('leaves a tilde fence as text on Space', async () => {
    using fixture = setupSingleParagraph()
    await userEvent.keyboard('~~~js x')
    expect(fixture.doc.toString()).toBe('doc(paragraph("~~~js x"))')
  })
})

describe('Enter in a code block', () => {
  function setupCode(text: string): Fixture {
    const fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js' }, text)))
    fixture.view.focus()
    return fixture
  }

  it('inserts a newline at the caret', async () => {
    using fixture = setupCode('one<a>two')
    await userEvent.keyboard('{Enter}')
    expect(docToMarkdown(fixture.doc)).toBe('```js\none\ntwo\n```\n')
    expect(fixture.selectionSnapshot).toBe('\none\n┃two\n')
  })

  it('replaces the selection with a newline', async () => {
    using fixture = setupCode('one<a> and <b>two')
    await userEvent.keyboard('{Enter}')
    expect(docToMarkdown(fixture.doc)).toBe('```js\none\ntwo\n```\n')
    expect(fixture.selectionSnapshot).toBe('\none\n┃two\n')
  })

  it('leaves the code block after two blank lines at its end', async () => {
    using fixture = setupCode('code<a>')
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard('{Enter}')
    expect(fixture.doc.textContent).toBe('code\n\n')
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard('x')
    expect(docToMarkdown(fixture.doc)).toBe('```js\ncode\n```\n\nx\n')
  })

  it('stays in the code block after two blank lines in its middle', async () => {
    using fixture = setupCode('one\n\n<a>two')
    await userEvent.keyboard('{Enter}')
    expect(docToMarkdown(fixture.doc)).toBe('```js\none\n\n\ntwo\n```\n')
  })
})

function setupParagraph() {
  const fixture = setupHeadlessFixture()
  const { n } = fixture
  fixture.set(n.doc(n.paragraph('foo<a>bar')))
  return fixture
}

describe('setCodeBlock', () => {
  it('turns the paragraph into a code block and keeps the caret', () => {
    const fixture = setupParagraph()
    const { editor } = fixture
    expect(editor.commands.setCodeBlock({ language: 'js' })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('```js\nfoobar\n```\n')
    expect(fixture.selectionSnapshot).toBe('foo┃bar')
  })
})

describe('insertCodeBlock', () => {
  it('adds an empty code block next to the paragraph', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>'), n.paragraph('bar')))
    expect(editor.commands.insertCodeBlock({ language: 'js' })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('foo\n\n```js\n```\n\nbar\n')
  })
})

describe('toggleCodeBlock', () => {
  it('turns a paragraph into a code block and back', () => {
    const fixture = setupParagraph()
    const { editor } = fixture
    expect(editor.commands.toggleCodeBlock({ language: 'js' })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('```js\nfoobar\n```\n')
    expect(editor.commands.toggleCodeBlock({ language: 'js' })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('foobar\n')
    expect(fixture.selectionSnapshot).toBe('foo┃bar')
  })
})

describe('setCodeBlockAttrs', () => {
  it('changes the language and keeps the fence style', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js', fenceStyle: 'tilde' }, 'foo<a>')))
    expect(editor.commands.setCodeBlockAttrs({ language: 'ts' })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('~~~ts\nfoo\n~~~\n')
  })

  it('does not apply outside a code block', () => {
    const fixture = setupParagraph()
    const { editor } = fixture
    expect(editor.commands.setCodeBlockAttrs({ language: 'ts' })).toBe(false)
  })
})
