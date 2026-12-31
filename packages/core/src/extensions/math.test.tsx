import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { undo } from 'wordgard/history'

import {
  findText,
  setupFixture,
  traceKeySelection,
  type Fixture,
} from '../wordgard/caret-fixture.ts'
import type { MarkMode } from '../wordgard/caret-fixture.ts'
import { getInlineRuns } from '../wordgard/inline.ts'

const editorRoot = page.locate('wg-content')
const preview = editorRoot.getByTestId('math-preview')
const mathContent = editorRoot.locate('[data-md-math-source]')

// An editor showing one paragraph in the given mark mode (caret at `<a>`).
function setup(mode: MarkMode, text: string): Fixture {
  const fixture = setupFixture({ extensionOptions: { markMode: mode } })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(text)))
  fixture.view.flush()
  fixture.view.focus()
  return fixture
}

describe('math preview rendering', () => {
  it('renders KaTeX output when the caret is elsewhere in focus mode', async () => {
    using fixture = setup('focus', 'A<a> $E=mc^2$ B')
    void fixture
    await expect.element(preview).toBeVisible()
    await expect.element(preview.locate('.katex')).toBeInTheDocument()
    await expect.element(mathContent).not.toBeVisible()
  })

  it('renders KaTeX output when the caret is elsewhere in hide mode', async () => {
    using fixture = setup('hide', 'A<a> $E=mc^2$ B')
    void fixture
    await expect.element(preview).toBeVisible()
    await expect.element(preview.locate('.katex')).toBeInTheDocument()
    await expect.element(mathContent).not.toBeVisible()
  })

  it('never renders a preview in show mode', async () => {
    using fixture = setup('show', 'A<a> $E=mc^2$ B')
    void fixture
    await expect.element(mathContent).toBeVisible()
    expect(preview.query()).toBeNull()
  })

  it('renders an error for invalid TeX without breaking the editor', async () => {
    using fixture = setup('focus', String.raw`A<a> $\frac{$ B`)
    await expect.element(preview.locate('.katex-error')).toBeInTheDocument()
    await userEvent.keyboard('ok')
    expect(fixture.doc.textContent()).toContain('Aok')
  })

  it('re-renders the preview after the formula is edited', async () => {
    using fixture = setup('focus', 'A $x<a>$ B')
    void fixture
    await userEvent.keyboard('y')
    // Leave the unit so the preview shows again, now with the new formula.
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    await expect.element(preview).toBeVisible()
    await expect.element(preview.locate('.katex')).toBeInTheDocument()
    await expect.element(preview).toMatchTextContent(/xy/)
  })
})

describe('math source reveal', () => {
  it('reveals the source when the caret is inside, in focus mode', async () => {
    using fixture = setup('focus', 'A $E=<a>mc^2$ B')
    void fixture
    await expect.element(mathContent).toBeVisible()
    await expect.element(preview).not.toBeVisible()
    // The dollars reveal along with the content.
    await expect.element(editorRoot.locate('[data-md-syntax]').first()).toBeVisible()
  })

  it('reveals the source when the caret is inside, even in hide mode', async () => {
    using fixture = setup('hide', 'A $E=<a>mc^2$ B')
    void fixture
    await expect.element(mathContent).toBeVisible()
    await expect.element(preview).not.toBeVisible()
    await expect.element(editorRoot.locate('[data-md-syntax]').first()).toBeVisible()
  })

  it('reveals at the unit boundary, before the opening dollar', async () => {
    using fixture = setup('focus', 'A B<a> $x$ C')
    void fixture
    await expect.element(preview).toBeVisible()
    await userEvent.keyboard('{ArrowRight}')
    await expect.element(mathContent).toBeVisible()
    await expect.element(preview).not.toBeVisible()
  })

  it('does not reveal bold in hide mode (the math reveal must not leak)', () => {
    using fixture = setup('hide', 'A **<a>bold** B')
    expect(fixture.dom.querySelector('[data-md-reveal]')).toBeNull()
  })

  it('restores the preview when the caret leaves the unit', async () => {
    using fixture = setup('focus', 'A $x<a>$ B')
    void fixture
    await expect.element(mathContent).toBeVisible()
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    await expect.element(preview).toBeVisible()
    await expect.element(mathContent).not.toBeVisible()
  })

  it('reveals the source after clicking the preview', async () => {
    using fixture = setup('focus', 'A<a> $E=mc^2$ B')
    void fixture
    await expect.element(preview).toBeVisible()
    await userEvent.click(preview)
    await expect.element(mathContent).toBeVisible()
    await expect.element(preview).not.toBeVisible()
  })
})

describe('math caret behavior', () => {
  it('walks through the revealed source with ArrowRight in focus mode', async () => {
    using fixture = setup('focus', 'A<a> $x$ B')
    expect(await traceKeySelection(fixture, 'ArrowRight', 6)).toMatchInlineSnapshot(`
      [
        "A┃ $x$ B",
        "A ┃$x$ B",
        "A $┃x$ B",
        "A $x┃$ B",
        "A $x$┃ B",
        "A $x$ ┃B",
        "A $x$ B┃",
      ]
    `)
  })

  it('walks through the revealed source with ArrowRight in hide mode', async () => {
    using fixture = setup('hide', 'A<a> $x$ B')
    expect(await traceKeySelection(fixture, 'ArrowRight', 6)).toMatchInlineSnapshot(`
      [
        "A┃ $x$ B",
        "A ⎦$x$ B",
        "A $⎣x$ B",
        "A $x⎦$ B",
        "A $x$⎣ B",
        "A $x$ ┃B",
        "A $x$ B┃",
      ]
    `)
  })

  it('typing at the revealed boundary grows the formula', async () => {
    using fixture = setup('focus', 'A $x<a>$ B')
    await userEvent.keyboard('yz')
    expect(fixture.doc.textContent()).toBe('A $xyz$ B')
    const pos = findText(fixture.doc, 'xyz')
    const markNames = marksAt(fixture, pos)
    expect(markNames).toEqual(['mdMath', 'mdPack'])
  })

  it('Backspace at the closing dollar dissolves the unit into plain text', async () => {
    using fixture = setup('hide', 'A $x$<a> B')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.doc.textContent()).toBe('A x B')
    const pos = findText(fixture.doc, 'x')
    expect(marksAt(fixture, pos)).toEqual([])
  })

  it('undo restores a dissolved unit', async () => {
    using fixture = setup('hide', 'A $x$<a> B')
    await userEvent.keyboard('{Backspace}')
    expect(fixture.doc.textContent()).toBe('A x B')
    Command.dispatch(fixture.view, undo)
    expect(fixture.doc.textContent()).toBe('A $x$ B')
    const pos = findText(fixture.doc, 'x')
    const markNames = marksAt(fixture, pos)
    expect(markNames).toEqual(['mdMath', 'mdPack'])
  })
})

describe('math DOM structure', () => {
  it('renders the unit as a widget with a preview and the source content', () => {
    using fixture = setup('focus', 'A<a> $x$ B')
    expect(mathContent.element().textContent).toBe('$x$')
    expect(
      editorRoot
        .locate('[data-md-syntax]')
        .elements()
        .map((el) => el.textContent),
    ).toEqual(['$', '$'])
    expect(preview.element()).toHaveAttribute('contenteditable', 'false')
    expect(Boolean(fixture.dom.querySelector('[data-md-reveal] [data-md-math-source]'))).toBe(false)
  })

  it('wraps the source in a reveal decoration when the caret is inside', () => {
    using fixture = setup('focus', 'A $<a>x$ B')
    expect(mathContent.element().textContent).toBe('$x$')
    expect(
      editorRoot
        .locate('[data-md-syntax]')
        .elements()
        .map((el) => el.textContent),
    ).toEqual(['$', '$'])
    expect(preview.element()).toHaveAttribute('contenteditable', 'false')
    expect(Boolean(fixture.dom.querySelector('[data-md-reveal] [data-md-math-source]'))).toBe(true)
  })
})

describe('math source spellcheck exemption', () => {
  it('renders the math source with spellcheck off', async () => {
    using fixture = setup('show', 'A<a> $E=mc^2$ B')
    void fixture
    await expect.element(mathContent).toHaveAttribute('spellcheck', 'false')
    await expect.element(mathContent).toHaveAttribute('autocorrect', 'off')
    await expect.element(mathContent).toHaveAttribute('autocapitalize', 'off')
    await expect.element(mathContent).toHaveAttribute('writingsuggestions', 'false')
    expect(mathContent.element()).toHaveProperty('spellcheck', false)
  })
})

function marksAt(fixture: Fixture, pos: number) {
  const block = fixture.doc.resolve(pos).textblockParent!
  return getInlineRuns(block.node, fixture.editor.getOptions(), fixture.doc)
    .filter((run) => run.from <= pos - block.start && pos - block.start < run.to)
    .map((run) => run.mark.name)
    .sort()
}
