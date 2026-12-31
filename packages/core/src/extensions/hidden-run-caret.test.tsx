import { isSafari } from '@meowdown/vitest/helpers'
import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { undo } from 'wordgard/history'
import { GardSelection } from 'wordgard/state'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { markdownToDoc } from '../converters/md-to-doc.ts'
import { traceKeySelection } from '../testing/caret.ts'
import { findText } from '../testing/find-text.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'
import { isApple } from '../utils/is-mod-event.ts'

import { isHiddenRunInterior } from './hidden-run.ts'
import type { MarkMode } from './mark-mode.ts'

const pmRoot = page.locate('.ProseMirror')

function setupMode(mode: MarkMode, text: string): Fixture {
  const fixture = setupFixture({ extensionOptions: { markMode: mode } })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(text)))
  fixture.view.focus()
  return fixture
}

// Click the editor at the viewport point `(x, y)` (a real pointer click, so the
// caret goes through the browser's hit testing and the pointer snap).
async function clickAt(fixture: Fixture, x: number, y: number): Promise<void> {
  const editorRect = fixture.dom.getBoundingClientRect()
  await userEvent.click(pmRoot, {
    position: { x: x - editorRect.left, y: y - editorRect.top },
  })
}

describe('hide mode arrow traversal', () => {
  it('ArrowLeft skips a hidden run interior but rests on both edges', async () => {
    using fixture = setupMode('hide', 'foo **bold** <a>bar')
    const steps = await traceKeySelection(fixture, 'ArrowLeft', 3)
    expect(steps).toMatchInlineSnapshot(`
      [
        "foo **bold** ┃bar",
        "foo **bold**⎣ bar",
        "foo **bold⎦** bar",
        "foo **bol┃d** bar",
      ]
    `)
  })

  it('ArrowRight mirrors the traversal', async () => {
    using fixture = setupMode('hide', 'foo <a>**bold** bar')
    const steps = await traceKeySelection(fixture, 'ArrowRight', 3)
    expect(steps).toMatchInlineSnapshot(`
      [
        "foo ⎦**bold** bar",
        "foo **⎣bold** bar",
        "foo **b┃old** bar",
        "foo **bo┃ld** bar",
      ]
    `)
  })

  it('ArrowRight crosses the closing run through both edges', async () => {
    using fixture = setupMode('hide', 'foo **bol<a>d** bar')
    const steps = await traceKeySelection(fixture, 'ArrowRight', 3)
    expect(steps).toMatchInlineSnapshot(`
      [
        "foo **bol┃d** bar",
        "foo **bold⎦** bar",
        "foo **bold**⎣ bar",
        "foo **bold** ┃bar",
      ]
    `)
  })

  it("traverses a link's trailing run in one step", async () => {
    using fixture = setupMode('hide', 'foo [docs](https://a.io) <a>bar')
    const steps = await traceKeySelection(fixture, 'ArrowLeft', 2)
    expect(steps).toMatchInlineSnapshot(`
      [
        "foo [docs](https://a.io) ┃bar",
        "foo [docs](https://a.io)⎣ bar",
        "foo [docs⎦](https://a.io) bar",
      ]
    `)
  })

  it('adjacent units expose both content edges but not the midpoint', async () => {
    using fixture = setupMode('hide', '**a**_b_<a>')
    const steps = await traceKeySelection(fixture, 'ArrowLeft', 4)
    expect(steps).toMatchInlineSnapshot(`
      [
        "**a**_b_⎣",
        "**a**_b⎦_",
        "**a**_⎣b_",
        "**a⎦**_b_",
        "**⎣a**_b_",
      ]
    `)
  })

  it('keeps focus and show modes untouched', async () => {
    using fixture = setupMode('focus', 'foo **b<a>old** bar')
    const steps = await traceKeySelection(fixture, 'ArrowLeft', 2)
    expect(steps).toMatchInlineSnapshot(`
      [
        "foo **b┃old** bar",
        "foo **┃bold** bar",
        "foo *┃*bold** bar",
      ]
    `)
  })
})

describe('hide mode pointer snapping', () => {
  it('lands at the unit outer edge when clicking at the left edge of a word', async () => {
    using fixture = setupMode('hide', 'foo **bold** bar')
    const coords = fixture.view.coordsAtPos(findText(fixture.doc, 'bold'), 1)
    await clickAt(fixture, coords.left + 1, (coords.top + coords.bottom) / 2)
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo ⎦**bold** bar"`)
  })

  it('lands after the unit when clicking at the right edge of a word', async () => {
    using fixture = setupMode('hide', 'foo **bold** bar')
    const coords = fixture.view.coordsAtPos(findText(fixture.doc, 'bold') + 4, -1)
    await clickAt(fixture, coords.right - 1, (coords.top + coords.bottom) / 2)
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **bold**⎣ bar"`)
  })

  it('lands at the unit outer edge when the selection is read late', async () => {
    using fixture = setupMode('hide', 'foo **bold** bar')
    const stall = () => {
      const until = performance.now() + 80
      while (performance.now() < until) {
        // Busy main thread: the selection read misses prosemirror-view's pointer window.
      }
    }
    window.addEventListener('mousedown', stall)
    window.addEventListener('mouseup', stall)
    try {
      const coords = fixture.view.coordsAtPos(findText(fixture.doc, 'bold'), 1)
      await clickAt(fixture, coords.left + 1, (coords.top + coords.bottom) / 2)
    } finally {
      window.removeEventListener('mousedown', stall)
      window.removeEventListener('mouseup', stall)
    }
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo ⎦**bold** bar"`)
  })
})

describe('hide mode selection extension', () => {
  it('Shift+ArrowLeft extends over a hidden run without cutting it', async () => {
    using fixture = setupMode('hide', 'foo **bold** <a>bar')
    await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **bold**❰ ❱bar"`)
    await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **bold❰** ❱bar"`)
  })
})

describe('hide mode caret invariants', () => {
  it('vertical motion never rests inside a hidden run', async () => {
    using fixture = setupMode('hide', 'aaaa aaaa aaaa')
    const { n } = fixture
    fixture.set(
      n.doc(n.paragraph('aaaa aaaa <a>aaaa'), n.paragraph('aa **bold** [docs](https://a.io) zz')),
    )
    fixture.view.focus()
    for (const key of ['ArrowDown', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowUp']) {
      await userEvent.keyboard(`{${key}}`)
      expect(isHiddenRunInterior(fixture.state, fixture.state.selection.head)).toBe(false)
    }
  })

  it('snaps a programmatic selection out of a run interior', () => {
    using fixture = setupMode('hide', 'foo **bold** <a>bar')
    const interior = findText(fixture.doc, 'bold') + 5
    fixture.view.dispatch({ selection: GardSelection.cursor(interior) })
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **bold⎦** bar"`)
  })
})

describe('hide mode Enter relocation', () => {
  it('splits after the unit at the closing content edge', async () => {
    using fixture = setupMode('hide', 'foo **bold<a>** bar')
    await userEvent.keyboard('{Enter}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`
      "
      foo **bold**
      ┃ bar
      "
    `)
  })

  it('splits before the unit at the opening content edge', async () => {
    using fixture = setupMode('hide', 'foo **<a>bold** bar')
    await userEvent.keyboard('{Enter}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`
      "
      foo 
      ⎦**bold** bar
      "
    `)
  })

  it('keeps the unit whole when splitting inside a bullet', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide' } })
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.paragraph('**<a>foo**'))))
    fixture.view.focus()
    await userEvent.keyboard('{Enter}')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      -
      - **foo**

      """
    `)
  })

  it('splits mid-unit in focus mode exactly as before', async () => {
    using fixture = setupMode('focus', '**b<a>old**')
    await userEvent.keyboard('{Enter}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`
      "
      **b
      ┃old**
      "
    `)
  })
})

describe('hide mode unformat deletion', () => {
  it('Backspace after a unit dissolves it', async () => {
    using fixture = setupMode('hide', 'foo **bold**<a> bar')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo bold┃ bar"`)
    expect(docToMarkdown(fixture.doc)).toBe('foo bold bar\n')
  })

  it('Backspace at the content edge deletes a content char', async () => {
    using fixture = setupMode('hide', 'foo **bold<a>** bar')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **bol⎦** bar"`)
    expect(docToMarkdown(fixture.doc)).toBe('foo **bol** bar\n')
  })

  it('Delete at the content edge dissolves the unit', async () => {
    using fixture = setupMode('hide', 'foo **bold<a>** bar')
    await userEvent.keyboard('{Delete}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo bold┃ bar"`)
  })

  it('Delete before a unit dissolves it', async () => {
    using fixture = setupMode('hide', 'foo <a>**bold** bar')
    await userEvent.keyboard('{Delete}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo ┃bold bar"`)
  })

  it('Backspace after a link dissolves the whole link in one undo step', async () => {
    using fixture = setupMode('hide', 'foo [docs](https://a.io)<a> bar')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo docs┃ bar"`)
    Command.dispatch(fixture.view, undo)
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo [docs](https://a.io)⎣ bar"`)
  })

  it("Backspace at a link's content start dissolves the link", async () => {
    using fixture = setupMode('hide', 'foo [<a>docs](https://a.io) bar')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo ┃docs bar"`)
  })

  it('dissolving an inner unit keeps the outer unit', async () => {
    using fixture = setupMode('hide', '**a *b*<a> c**')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"**a b┃ c**"`)
    expect(docToMarkdown(fixture.doc)).toBe('**a b c**\n')
  })

  it('dissolving a triple run removes both nested units', async () => {
    using fixture = setupMode('hide', '***x***<a>')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"x┃"`)
  })

  it('a merged run dissolves only the adjacent unit', async () => {
    using fixture = setupMode('hide', '**a**_<a>b_')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"**a**⎣b"`)
    expect(docToMarkdown(fixture.doc)).toBe('**a**b\n')
  })

  it('a fully hidden unit deletes entirely', async () => {
    using fixture = setupMode('hide', 'x[](https://a.io)<a>y')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"x┃y"`)
  })

  it('atom deletion stays with atom navigation at a shared boundary', async () => {
    using fixture = setupMode('hide', '**bold**[[note]]<a>')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"**bold**⎣"`)
  })

  it('unformat wins over atom one-char deletion at a shared boundary', async () => {
    using fixture = setupMode('hide', '**bold**<a>[[note]]')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"bold┃[[note]]"`)
  })

  it('a range selection still deletes natively', async () => {
    using fixture = setupMode('hide', 'foo **bold** <a>bar')
    await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **bold❰** ❱bar"`)
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **bold┃bar"`)
  })

  it('keeps the per-char deletion in focus mode', async () => {
    using fixture = setupMode('focus', 'foo **bold**<a> bar')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **bold*┃ bar"`)
  })
})

describe('hide mode complex cases', () => {
  it('treats a link title as part of the hidden tail', async () => {
    using fixture = setupMode('hide', 'foo [docs](https://a.io "hi") <a>bar')
    const steps = await traceKeySelection(fixture, 'ArrowLeft', 3)
    expect(steps).toMatchInlineSnapshot(`
      [
        "foo [docs](https://a.io "hi") ┃bar",
        "foo [docs](https://a.io "hi")⎣ bar",
        "foo [docs⎦](https://a.io "hi") bar",
        "foo [doc┃s](https://a.io "hi") bar",
      ]
    `)
  })

  it('Enter never orphans link markers', async () => {
    using fixture = setupMode('hide', 'foo [docs<a>](https://a.io) bar')
    await userEvent.keyboard('{Enter}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`
      "
      foo [docs](https://a.io)
      ┃ bar
      "
    `)
  })

  it('clicking into the link text keeps typing inside the link', async () => {
    using fixture = setupMode('hide', 'foo [docs](https://a.io) bar')
    const boundary = findText(fixture.doc, 'docs') + 2
    const coords = fixture.view.coordsAtPos(boundary, -1)
    await clickAt(fixture, coords.left, (coords.top + coords.bottom) / 2)
    await userEvent.keyboard('x')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo [dox┃cs](https://a.io) bar"`)
  })

  it('traverses a triple marker as one run per side', async () => {
    using fixture = setupMode('hide', '***x***<a>')
    const steps = await traceKeySelection(fixture, 'ArrowLeft', 3)
    expect(steps).toMatchInlineSnapshot(`
      [
        "***x***⎣",
        "***x⎦***",
        "***⎣x***",
        "⎦***x***",
      ]
    `)
  })

  it('Enter at an inner content edge relocates to the inner unit edge', async () => {
    using fixture = setupMode('hide', '**a *b<a>* c**')
    await userEvent.keyboard('{Enter}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`
      "
      **a *b*
      ┃ c**
      "
    `)
  })

  it('steps through a tag character by character', async () => {
    using fixture = setupMode('hide', 'a #tag <a>b')
    const steps = await traceKeySelection(fixture, 'ArrowLeft', 3)
    expect(steps).toMatchInlineSnapshot(`
      [
        "a #tag ┃b",
        "a #tag┃ b",
        "a #ta┃g b",
        "a #t┃ag b",
      ]
    `)
  })

  it('steps through a bare autolink character by character', async () => {
    using fixture = setupMode('hide', 'see https://a.io<a> end')
    const steps = await traceKeySelection(fixture, 'ArrowLeft', 2)
    expect(steps).toMatchInlineSnapshot(`
      [
        "see https://a.io┃ end",
        "see https://a.i┃o end",
        "see https://a.┃io end",
      ]
    `)
  })

  it('leaves code blocks untouched', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide' } })
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('**fo<a>o**')))
    fixture.view.focus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"**f┃oo**"`)
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"**┃oo**"`)
  })

  it('dissolves inline code like bold', async () => {
    using fixture = setupMode('hide', 'run `ls`<a> now')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"run ls┃ now"`)
  })

  it('dissolves highlight and strikethrough like bold', async () => {
    {
      using fixture = setupMode('hide', '==x==<a>')
      await userEvent.keyboard('{Backspace}')
      expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"x┃"`)
    }
    {
      using fixture = setupMode('hide', '~~x~~<a>')
      await userEvent.keyboard('{Backspace}')
      expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"x┃"`)
    }
  })

  it('keeps a unit alone in a paragraph fully reachable', async () => {
    using fixture = setupMode('hide', '**bold**<a>')
    const steps = await traceKeySelection(fixture, 'ArrowLeft', 3)
    expect(steps).toMatchInlineSnapshot(`
      [
        "**bold**⎣",
        "**bold⎦**",
        "**bol┃d**",
        "**bo┃ld**",
      ]
    `)
  })

  it('Backspace at paragraph start joins across a trailing unit', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide' } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('foo **bold**'), n.paragraph('<a>bar')))
    fixture.view.focus()
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **bold**⎣bar"`)
  })

  it('keeps the caret on a rest position after native word deletion', async () => {
    // Native word deletion is engine- and platform-defined: macOS Chromium
    // deletes the space plus the closing markers, Firefox the whole word plus
    // markers, and Linux binds the shortcut to Ctrl instead of Alt. The exact
    // deletion is deliberately unspecified; the snap invariant must hold
    // everywhere (the reparse turns any orphaned markers into literal text).
    using fixture = setupMode('hide', 'foo **bold** <a>bar')
    await userEvent.keyboard('{Alt>}{Backspace}{/Alt}')
    await userEvent.keyboard('{Control>}{Backspace}{/Control}')
    expect(isHiddenRunInterior(fixture.state, fixture.state.selection.head)).toBe(false)
  })
})

describe('hide mode typing at coincident positions', () => {
  it('typing at the content edge joins the unit', async () => {
    using fixture = setupMode('hide', 'foo **bold<a>** bar')
    await userEvent.keyboard('x')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **boldx⎦** bar"`)
    expect(docToMarkdown(fixture.doc)).toBe('foo **boldx** bar\n')
  })

  it('typing at the outer edge stays plain', async () => {
    using fixture = setupMode('hide', 'foo **bold**<a> bar')
    await userEvent.keyboard('x')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"foo **bold**x┃ bar"`)
    expect(docToMarkdown(fixture.doc)).toBe('foo **bold**x bar\n')
  })
})

function setupMarkdown(mode: MarkMode, markdown: string): Fixture {
  const fixture = setupFixture({ extensionOptions: { markMode: mode } })
  fixture.set(markdownToDoc(markdown, { nodes: fixture.n }))
  fixture.view.focus()
  fixture.view.dispatch({ selection: GardSelection.near(fixture.state, 0, 1) })
  return fixture
}

async function press(key: string, times = 1): Promise<void> {
  for (let index = 0; index < times; index++) await userEvent.keyboard(key)
}

async function pressLineEnd(): Promise<void> {
  await userEvent.keyboard(isApple ? '{Meta>}{ArrowRight}{/Meta}' : '{End}')
}

async function pressShiftLineEnd(): Promise<void> {
  await userEvent.keyboard(
    isApple ? '{Shift>}{Meta>}{ArrowRight}{/Meta}{/Shift}' : '{Shift>}{End}{/Shift}',
  )
}

function getHeadText(fixture: Fixture): string {
  return fixture.state.sel.head.parent.node.textContent()
}

describe('typing after the syntax around the caret changes', () => {
  it('types at the caret after a style that holds another style unwraps', async () => {
    using fixture = setupMarkdown('focus', 'aa **bold *in* side** b')
    await pressLineEnd()
    await press('{Backspace}', 4)
    await userEvent.keyboard('X')
    expect(docToMarkdown(fixture.doc)).toBe('aa **bold *in* sideX\n')
  })

  it('types at the caret in hide mode after a style that holds code unwraps', async () => {
    using fixture = setupMarkdown('hide', 'a *b `c` d* e')
    await pressLineEnd()
    await press('{Backspace}', 3)
    await userEvent.keyboard('X')
    expect(docToMarkdown(fixture.doc)).toBe('a b `c` dX\n')
  })
})

describe('vertical motion across hidden or revealed syntax', () => {
  it('ArrowDown leaves a line that starts with a revealed style', async () => {
    using fixture = setupMarkdown('focus', 'xxxx\n\n**a** b\n\nzzzz')
    await press('{ArrowDown}', 2)
    expect(getHeadText(fixture)).toBe('zzzz')
  })

  it('ArrowDown leaves the first line from inside a style', async () => {
    using fixture = setupMarkdown('hide', '**a** b\n\nzzzz')
    await press('{ArrowRight}', 3)
    await press('{ArrowDown}')
    expect(getHeadText(fixture)).toBe('zzzz')
  })

  it('ArrowUp goes up to the document start', async () => {
    using fixture = setupMarkdown('hide', 'xxxxxxxx\n\nab **cd**\n\nzzzzzzzz')
    await userEvent.keyboard('{ControlOrMeta>}{ArrowDown}{/ControlOrMeta}')
    await press('{ArrowUp}', 4)
    expect(fixture.selectionSnapshot).toBe('\n┃xxxxxxxx\nab **cd**\nzzzzzzzz\n')
  })

  it('ArrowUp leaves a line that starts with inline math', async () => {
    using fixture = setupMarkdown('hide', 'xx\n\n$a^2$ y\n\nzz')
    await userEvent.keyboard('{ControlOrMeta>}{ArrowDown}{/ControlOrMeta}')
    await press('{ArrowUp}', 2)
    expect(getHeadText(fixture)).toBe('xx')
  })

  it('Shift+ArrowDown extends the selection by one line for each press', async () => {
    using fixture = setupMarkdown('hide', '**a** b\n\n**c** d\n\nzzzz')
    await press('{Shift>}{ArrowDown}{/Shift}')
    expect(getHeadText(fixture)).toBe('**c** d')
    await press('{Shift>}{ArrowDown}{/Shift}')
    expect(getHeadText(fixture)).toBe('zzzz')
  })
})

describe('line-boundary motion at hidden syntax', () => {
  const lines = [
    '**bold** bb',
    '[link](https://a.co) x',
    '***both*** x',
    '[[Daily journal]]',
    '**bold**',
    '*em*',
    '`code`',
    '[link](https://a.co)',
    '==mark==',
    '~~del~~',
  ]

  it.each(lines)('goes to the end of %s', async (line) => {
    using fixture = setupMarkdown('hide', line)
    await pressLineEnd()
    expect(fixture.state.selection.empty).toBe(true)
    expect(fixture.state.selection.head).toBe(1 + line.length)
    await press('{Enter}')
    await userEvent.keyboard('n')
    expect(docToMarkdown(fixture.doc)).toBe(`${line}\n\nn\n`)
  })

  it.each(lines)('selects %s', async (line) => {
    using fixture = setupMarkdown('hide', line)
    await pressShiftLineEnd()
    const { from, to } = fixture.state.selection
    expect([from, to]).toEqual([1, 1 + line.length])
  })

  it.runIf(isApple).each(lines)('Cmd+Backspace empties %s', async (line) => {
    using fixture = setupMarkdown('hide', line)
    await pressLineEnd()
    await userEvent.keyboard('{Meta>}{Backspace}{/Meta}')
    expect(fixture.doc.textContent()).toBe('')
  })
})

describe('a pointer next to hidden syntax', () => {
  it('selects a one-letter styled word with a double click', async () => {
    using fixture = setupMarkdown('hide', 'a **b**')
    const position = findText(fixture.doc, 'b')
    const coords = fixture.view.coordsAtPos(position, 1)
    const editorRect = fixture.dom.getBoundingClientRect()
    await userEvent.dblClick(pmRoot, {
      position: {
        x: coords.left - editorRect.left + 7,
        y: (coords.top + coords.bottom) / 2 - editorRect.top,
      },
    })
    const { from, to } = fixture.state.selection
    expect([from, to]).toEqual([position, position + 1])
  })

  it('puts the caret in the closest paragraph after a click between two', async () => {
    using fixture = setupMarkdown('hide', 'aaa\n\nbbb')
    const style = document.createElement('style')
    style.textContent = '.ProseMirror p { margin: 0 0 40px }'
    document.head.append(style)
    try {
      const coords = fixture.view.coordsAtPos(findText(fixture.doc, 'aaa') + 3, -1)
      await clickAt(fixture, coords.right, coords.bottom + 8)
      expect(fixture.selectionSnapshot).toBe('\naaa┃\nbbb\n')
    } finally {
      style.remove()
    }
  })

  // TODO: Safari puts the caret at the start of the line in this layout.
  it.skipIf(isSafari())('stays in the style after a click at the right of a line', async () => {
    using fixture = setupMarkdown('focus', 'aa **bold**')
    const coords = fixture.view.coordsAtPos(findText(fixture.doc, 'bold') + 6, -1)
    await clickAt(fixture, coords.right + 30, (coords.top + coords.bottom) / 2)
    expect(fixture.selectionSnapshot).toBe('aa **bold┃**')
  })
})
