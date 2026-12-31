import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import type { Plot } from 'wordgard/doc'
import { GardSelection } from 'wordgard/state'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { findText } from '../testing/find-text.ts'
import { setupFixture } from '../testing/index.ts'
import { marksAt } from '../testing/marks-at.ts'

function getBlockText(doc: Plot.Doc, index: number): string {
  const block = doc.content[index]
  if (!block.isPlot) throw new Error(`Block ${index} has no text`)
  return block.textContent()
}

describe('toggleStrong command', () => {
  it('wraps the selection and re-derives marks', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('say <a>hello<b> end')))
    expect(editor.commands.toggleStrong()).toBe(true)
    expect(getBlockText(fixture.doc, 0)).toBe('say **hello** end')
    expect(marksAt(fixture.state, findText(fixture.doc, 'hello') + 1)).toContain('mdStrong')
  })

  it('selects the content, not the delimiters, after wrapping', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>hello<b>')))
    editor.commands.toggleStrong()
    const { from, to } = fixture.state.selection
    expect(fixture.doc.textContent({ from: from, to: to })).toBe('hello')
  })

  it('round-trips: toggling twice restores the text', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('say <a>hello<b> end')))
    editor.commands.toggleStrong()
    editor.commands.toggleStrong()
    expect(getBlockText(fixture.doc, 0)).toBe('say hello end')
  })

  it('one undo restores the original text', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('say <a>hello<b> end')))
    editor.commands.toggleStrong()
    editor.commands.undo()
    expect(getBlockText(fixture.doc, 0)).toBe('say hello end')
  })

  it('applies per block across a multi-paragraph selection', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>aa'), n.paragraph('bb<b>')))
    editor.commands.toggleStrong()
    expect(getBlockText(fixture.doc, 0)).toBe('**aa**')
    expect(getBlockText(fixture.doc, 1)).toBe('**bb**')
  })

  it('mixed state bolds the plain block and leaves the bold one alone', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>**aa**'), n.paragraph('bb<b>')))
    editor.commands.toggleStrong()
    expect(getBlockText(fixture.doc, 0)).toBe('**aa**')
    expect(getBlockText(fixture.doc, 1)).toBe('**bb**')
  })

  it('removes across blocks when everything is bold', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>**aa**'), n.paragraph('**bb**<b>')))
    editor.commands.toggleStrong()
    expect(getBlockText(fixture.doc, 0)).toBe('aa')
    expect(getBlockText(fixture.doc, 1)).toBe('bb')
  })

  it('works inside headings and blockquotes', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.heading({ level: 1 }, '<a>title'), n.blockquote(n.paragraph('quote<b>'))))
    editor.commands.toggleStrong()
    expect(getBlockText(fixture.doc, 0)).toBe('**title**')
    expect(getBlockText(fixture.doc, 1)).toBe('**quote**')
  })

  it('works inside a table cell', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.table(n.tableRow(n.tableCell('cell <a>text<b>')))))
    editor.commands.toggleStrong()
    expect(fixture.doc.textContent()).toBe('cell **text**')
  })

  it('refuses inside code blocks', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: '' }, 'const <a>a<b> = 1')))
    expect(editor.commands.toggleStrong()).toBe(false)
    expect(getBlockText(fixture.doc, 0)).toBe('const a = 1')
  })

  it('skips the code block inside a wider selection', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(
      n.doc(n.paragraph('<a>aa'), n.codeBlock({ language: '' }, 'code'), n.paragraph('bb<b>')),
    )
    editor.commands.toggleStrong()
    expect(getBlockText(fixture.doc, 0)).toBe('**aa**')
    expect(getBlockText(fixture.doc, 1)).toBe('code')
    expect(getBlockText(fixture.doc, 2)).toBe('**bb**')
  })

  it('refuses on a node selection', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('a'), n.horizontalRule()))
    editor.dispatch({ selection: GardSelection.node(3, fixture.doc.content[1]) })
    expect(editor.commands.toggleStrong()).toBe(false)
  })
})

describe('toggleStrong caret', () => {
  it('plants a pair, then typing makes it real strong', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    editor.commands.toggleStrong()
    expect(getBlockText(fixture.doc, 0)).toBe('****')
    editor.commands.insertText({ text: 'x' })
    expect(getBlockText(fixture.doc, 0)).toBe('**x**')
    expect(marksAt(fixture.state, findText(fixture.doc, 'x') + 1)).toContain('mdStrong')
  })

  it('toggling right back removes the planted pair', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    editor.commands.toggleStrong()
    editor.commands.toggleStrong()
    expect(getBlockText(fixture.doc, 0)).toBe('')
  })

  it('hops out of a span, so typing continues unformatted', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('**bo<a>ld**')))
    editor.commands.toggleStrong()
    editor.commands.insertText({ text: 'x' })
    expect(getBlockText(fixture.doc, 0)).toBe('**bold**x')
  })

  it('hops into a span from its outer edge, so typing extends it', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('**bold**<a> x')))
    editor.commands.toggleStrong()
    editor.commands.insertText({ text: 'y' })
    expect(getBlockText(fixture.doc, 0)).toBe('**boldy** x')
  })

  it('refuses inside a code span', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('`co<a>de`')))
    expect(editor.commands.toggleStrong()).toBe(false)
  })
})

describe('keymap', () => {
  it('Mod-b toggles strong', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>hello<b>')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}b{/ControlOrMeta}')
    expect(getBlockText(fixture.doc, 0)).toBe('**hello**')
  })

  it.each([
    ['b', '**bold**'],
    ['i', '*bold*'],
    ['e', '`bold`'],
  ])('Mod-%s wraps the selection', async (key, expected) => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>bold<b>')))
    fixture.view.focus()
    await userEvent.keyboard(`{ControlOrMeta>}${key}{/ControlOrMeta}`)
    expect(docToMarkdown(fixture.doc)).toBe(`${expected}\n`)
  })

  it('Mod-Shift-x wraps the selection in ~~', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>bold<b>')))
    fixture.view.focus()
    await userEvent.keyboard(`{ControlOrMeta>}{Shift>}x{/Shift}{/ControlOrMeta}`)
    expect(docToMarkdown(fixture.doc)).toBe('~~bold~~\n')
  })

  it('Mod-Shift-h wraps the selection in ==', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>bold<b>')))
    fixture.view.focus()
    await userEvent.keyboard(`{ControlOrMeta>}{Shift>}h{/Shift}{/ControlOrMeta}`)
    expect(docToMarkdown(fixture.doc)).toBe('==bold==\n')
  })

  it('Mod-Shift-h unwraps an existing highlight', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('==<a>bold<b>==')))
    fixture.view.focus()
    await userEvent.keyboard(`{ControlOrMeta>}{Shift>}h{/Shift}{/ControlOrMeta}`)
    expect(docToMarkdown(fixture.doc)).toBe('bold\n')
  })
})

describe('a declined toggle key', () => {
  it.each(['b', 'i', 'e'])(
    'Mod-%s in a code block leaves the text and the typing alone',
    async (key) => {
      using fixture = setupFixture()
      const { n } = fixture
      fixture.set(n.doc(n.codeBlock({ language: 'js' }, '<a>const')))
      fixture.view.focus()
      await userEvent.keyboard(`{ControlOrMeta>}${key}{/ControlOrMeta}`)
      await userEvent.keyboard('q')
      expect(getBlockText(fixture.doc, 0)).toBe('qconst')
    },
  )

  it.each(['b', 'i', 'e'])(
    'Mod-%s over text in a code block leaves the text alone',
    async (key) => {
      using fixture = setupFixture()
      const { n } = fixture
      fixture.set(n.doc(n.codeBlock({ language: 'js' }, '<a>const<b> x')))
      fixture.view.focus()
      await userEvent.keyboard(`{ControlOrMeta>}${key}{/ControlOrMeta}`)
      expect(getBlockText(fixture.doc, 0)).toBe('const x')
      await userEvent.keyboard('q')
      expect(getBlockText(fixture.doc, 0)).toBe('q x')
    },
  )

  it('Mod-i before an unclosed delimiter leaves the text and the typing alone', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>*caa x')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}i{/ControlOrMeta}')
    await userEvent.keyboard('a')
    expect(getBlockText(fixture.doc, 0)).toBe('a*caa x')
  })
})

describe('commands with nothing to act on', () => {
  it.each([
    ['toggleStrong', 'a code block'],
    ['toggleEm', 'a code block'],
    ['toggleCode', 'a code block'],
    ['toggleDel', 'a code block'],
    ['toggleHighlight', 'a code block'],
    ['insertLink', 'a code block'],
    ['insertLink', 'a caret'],
    ['updateLink', 'a caret'],
    ['removeLink', 'a caret'],
  ] as const)('%s returns false for %s', (command, place) => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    const block = place === 'a caret' ? n.paragraph('ab<a>cd') : n.codeBlock({}, 'ab<a>cd')
    fixture.set(n.doc(block))
    expect(editor.commands[command]({})).toBe(false)
    expect(getBlockText(fixture.doc, 0)).toBe('abcd')
  })
})

describe('other constructs', () => {
  it('toggleEm, toggleCode, toggleDel, toggleHighlight wrap with their delimiters', () => {
    for (const [command, expected] of [
      ['toggleEm', '*hello*'],
      ['toggleCode', '`hello`'],
      ['toggleDel', '~~hello~~'],
      ['toggleHighlight', '==hello=='],
    ] as const) {
      using fixture = setupFixture()
      const { editor, n } = fixture
      fixture.set(n.doc(n.paragraph('<a>hello<b>')))
      editor.commands[command]()
      expect(getBlockText(fixture.doc, 0)).toBe(expected)
    }
  })
})
