import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import type { Plot } from 'wordgard/doc'
import { undo } from 'wordgard/history'
import { GardSelection } from 'wordgard/state'

import { findText, setupFixture } from '../wordgard/caret-fixture.ts'
import { docToMarkdown } from '../wordgard/converters.ts'
import { toggleInline } from '../wordgard/formatting.ts'
import { getInlineRuns } from '../wordgard/inline.ts'
import { replaceText } from '../wordgard/links-trigger.ts'
import {
  Heading,
  Blockquote,
  BlockCell,
  Table,
  TableRow,
  HorizontalRule,
  documentSchema,
} from '../wordgard/schema.ts'

function marksAt(doc: Plot.Doc, pos: number) {
  const block = doc.resolve(pos).textblockParent
  if (!block) return []
  return getInlineRuns(block.node, {}, doc)
    .filter((run) => block.start + run.from < pos && block.start + run.to >= pos)
    .map((run) => run.mark.name)
}

function blockText(doc: Plot.Doc, index: number) {
  const node = doc.content[index]
  if (!node.isPlot) throw new Error('Expected block')
  return node.textContent()
}

describe('toggleStrong command', () => {
  it('wraps the selection and re-derives marks', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('say <a>hello<b> end')))
    expect(Command.dispatch(view, toggleInline, 'strong')).toBe(true)
    expect(blockText(fixture.doc, 0)).toBe('say **hello** end')
    expect(marksAt(fixture.doc, findText(fixture.doc, 'hello') + 1)).toContain('mdStrong')
  })

  it('selects the content, not the delimiters, after wrapping', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>hello<b>')))
    Command.dispatch(view, toggleInline, 'strong')
    const { from, to } = fixture.state.selection
    expect(fixture.doc.textContent({ from, to })).toBe('hello')
  })

  it('round-trips: toggling twice restores the text', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('say <a>hello<b> end')))
    Command.dispatch(view, toggleInline, 'strong')
    Command.dispatch(view, toggleInline, 'strong')
    expect(blockText(fixture.doc, 0)).toBe('say hello end')
  })

  it('one undo restores the original text', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('say <a>hello<b> end')))
    Command.dispatch(view, toggleInline, 'strong')
    Command.dispatch(view, undo)
    expect(blockText(fixture.doc, 0)).toBe('say hello end')
  })

  it('applies per block across a multi-paragraph selection', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>aa'), n.paragraph('bb<b>')))
    Command.dispatch(view, toggleInline, 'strong')
    expect(blockText(fixture.doc, 0)).toBe('**aa**')
    expect(blockText(fixture.doc, 1)).toBe('**bb**')
  })

  it('mixed state bolds the plain block and leaves the bold one alone', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>**aa**'), n.paragraph('bb<b>')))
    Command.dispatch(view, toggleInline, 'strong')
    expect(blockText(fixture.doc, 0)).toBe('**aa**')
    expect(blockText(fixture.doc, 1)).toBe('**bb**')
  })

  it('removes across blocks when everything is bold', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>**aa**'), n.paragraph('**bb**<b>')))
    Command.dispatch(view, toggleInline, 'strong')
    expect(blockText(fixture.doc, 0)).toBe('aa')
    expect(blockText(fixture.doc, 1)).toBe('bb')
  })

  it('works inside headings and blockquotes', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(
      n.doc(
        Heading.of(1).create(n.paragraph('<a>title').content),
        Blockquote.create([n.paragraph('quote<b>')]),
      ),
    )
    Command.dispatch(view, toggleInline, 'strong')
    expect(blockText(fixture.doc, 0)).toBe('**title**')
    expect(blockText(fixture.doc, 1)).toBe('**quote**')
  })

  it('works inside a table cell', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(
      n.doc(Table.create([TableRow.create([BlockCell.create([n.paragraph('cell <a>text<b>')])])])),
    )
    Command.dispatch(view, toggleInline, 'strong')
    expect(blockText(fixture.doc, 0)).toBe('cell **text**')
  })

  it('refuses inside code blocks', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: '' }, 'const <a>a<b> = 1')))
    expect(Command.dispatch(view, toggleInline, 'strong')).toBe(false)
    expect(blockText(fixture.doc, 0)).toBe('const a = 1')
  })

  it('skips the code block inside a wider selection', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(
      n.doc(n.paragraph('<a>aa'), n.codeBlock({ language: '' }, 'code'), n.paragraph('bb<b>')),
    )
    Command.dispatch(view, toggleInline, 'strong')
    expect(blockText(fixture.doc, 0)).toBe('**aa**')
    expect(blockText(fixture.doc, 1)).toBe('code')
    expect(blockText(fixture.doc, 2)).toBe('**bb**')
  })

  it('refuses on a node selection', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(documentSchema.doc([n.paragraph('a'), HorizontalRule]))
    view.dispatch({ selection: GardSelection.node(3, HorizontalRule) })
    expect(Command.dispatch(view, toggleInline, 'strong')).toBe(false)
  })
})

describe('toggleStrong caret', () => {
  it('plants a pair, then typing makes it real strong', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    Command.dispatch(view, toggleInline, 'strong')
    expect(blockText(fixture.doc, 0)).toBe('****')
    replaceText(view, view.state.selection.from, view.state.selection.to, 'x')
    expect(blockText(fixture.doc, 0)).toBe('**x**')
    expect(marksAt(fixture.doc, findText(fixture.doc, 'x') + 1)).toContain('mdStrong')
  })

  it('toggling right back removes the planted pair', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    Command.dispatch(view, toggleInline, 'strong')
    Command.dispatch(view, toggleInline, 'strong')
    expect(blockText(fixture.doc, 0)).toBe('')
  })

  it('hops out of a span, so typing continues unformatted', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('**bo<a>ld**')))
    Command.dispatch(view, toggleInline, 'strong')
    replaceText(view, view.state.selection.from, view.state.selection.to, 'x')
    expect(blockText(fixture.doc, 0)).toBe('**bold**x')
  })

  it('hops into a span from its outer edge, so typing extends it', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('**bold**<a> x')))
    Command.dispatch(view, toggleInline, 'strong')
    replaceText(view, view.state.selection.from, view.state.selection.to, 'y')
    expect(blockText(fixture.doc, 0)).toBe('**boldy** x')
  })

  it('refuses inside a code span', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('`co<a>de`')))
    expect(Command.dispatch(view, toggleInline, 'strong')).toBe(false)
  })
})

describe('keymap', () => {
  it('Mod-b toggles strong', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>hello<b>')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}b{/ControlOrMeta}')
    expect(blockText(fixture.doc, 0)).toBe('**hello**')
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

describe('other constructs', () => {
  it('toggleEm, toggleCode, toggleDel, toggleHighlight wrap with their delimiters', () => {
    for (const [command, expected] of [
      ['em', '*hello*'],
      ['code', '`hello`'],
      ['del', '~~hello~~'],
      ['highlight', '==hello=='],
    ] as const) {
      using fixture = setupFixture()
      const { view, n } = fixture
      fixture.set(n.doc(n.paragraph('<a>hello<b>')))
      Command.dispatch(view, toggleInline, command)
      expect(blockText(fixture.doc, 0)).toBe(expected)
    }
  })
})
