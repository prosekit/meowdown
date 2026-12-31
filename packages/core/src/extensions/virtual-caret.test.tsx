import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { GardSelection } from 'wordgard/state'

import { setupFixture, type Fixture } from '../testing/index.ts'

import { updateEditorConfig } from './editor-config.ts'
import type { MarkMode } from './mark-mode.ts'
import { defineVirtualCaret } from './virtual-caret.ts'

const caret = page.getByTestId('virtual-caret')
const pmRoot = page.locate('.ProseMirror')

function setupMode(mode: MarkMode, text: string): Fixture {
  const fixture = setupFixture({ extensionOptions: { markMode: mode } })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(text)))
  fixture.view.focus()
  return fixture
}

function getCaretElement(): HTMLElement {
  return caret.element() as HTMLElement
}

describe('virtual caret rendering', () => {
  it('draws a visible caret with a height when focused', async () => {
    using fixture = setupMode('hide', 'hello <a>world')
    void fixture
    await expect.element(caret).toBeVisible()
    const height = Number.parseFloat(getCaretElement().style.height)
    expect(height).toBeGreaterThan(0)
  })

  it('draws in every mark mode', async () => {
    for (const mode of ['hide', 'focus', 'show'] as const) {
      using fixture = setupMode(mode, 'hello <a>world')
      void fixture
      await expect.element(caret).toBeVisible()
    }
  })

  it('hides the caret when the editor is blurred', async () => {
    using fixture = setupMode('hide', 'hello <a>world')
    await expect.element(caret).toBeVisible()
    fixture.dom.blur()
    await expect.element(caret).not.toBeVisible()
  })

  it('hides the caret for a range selection', async () => {
    using fixture = setupMode('hide', 'hello <a>world')
    void fixture
    await expect.element(caret).toBeVisible()
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}')
    await expect.element(caret).not.toBeVisible()
  })

  it('hides the caret when an atom is selected', async () => {
    using fixture = setupMode('hide', 'a<a>[[note]]b')
    void fixture
    await expect.element(caret).toBeVisible()
    await userEvent.keyboard('{ArrowRight}')
    await expect.element(caret).not.toBeVisible()
  })

  it('restarts the blink animation on caret movement', async () => {
    using fixture = setupMode('hide', 'hello <a>world')
    void fixture
    await expect.element(caret).toBeVisible()
    const [blink] = getCaretElement().getAnimations()
    await expect.poll(() => blink.startTime).toBeTypeOf('number')
    const before = Number(blink.startTime)
    await userEvent.keyboard('{ArrowRight}')
    await expect.poll(() => Number(blink.startTime)).toBeGreaterThan(before)
  })

  it('follows the selection horizontally', async () => {
    using fixture = setupMode('hide', '<a>hello world')
    await expect.element(caret).toBeVisible()
    const start = new DOMMatrixReadOnly(getCaretElement().style.transform).e
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
    fixture.view.flush()
    await expect.element(caret).toBeVisible()
    const moved = new DOMMatrixReadOnly(getCaretElement().style.transform).e
    expect(moved).toBeGreaterThan(start)
  })

  it('keeps typing working with the transparent native caret', async () => {
    using fixture = setupMode('hide', 'hello <a>world')
    await userEvent.keyboard('x')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"hello x┃world"`)
  })

  it('moves to the new code-block line immediately after Enter', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.view.focus()

    fixture.set(n.doc(n.codeBlock('line1\nline2<a>')))
    await expect.element(caret).toBeVisible()
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`
      "
      line1
      line2┃
      "
    `)
    const top1 = getCaretElement().getBoundingClientRect().top

    await userEvent.keyboard('{Enter}')
    fixture.view.flush()
    await expect.element(caret).toBeVisible()
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`
      "
      line1
      line2
      ┃
      "
    `)
    const top2 = getCaretElement().getBoundingClientRect().top

    await userEvent.keyboard('a')
    fixture.view.flush()
    await expect.element(caret).toBeVisible()
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`
      "
      line1
      line2
      a┃
      "
    `)
    const top3 = getCaretElement().getBoundingClientRect().top

    expect(top2 - top1).toBeGreaterThan(10)
    expect(Math.abs(top3 - top2)).toBeLessThan(5)
  })
})

describe('virtual caret geometry next to hidden runs (hide mode)', () => {
  it('is visible and full-height right after a hidden closing run', async () => {
    using fixture = setupMode('hide', 'foo **bold**<a> bar')
    void fixture
    await expect.element(caret).toBeVisible()
    const height = Number.parseFloat(getCaretElement().style.height)
    expect(height).toBeGreaterThan(0)
  })

  it('is visible at a unit outer edge at paragraph start', async () => {
    using fixture = setupMode('hide', '<a>**bold** rest')
    void fixture
    await expect.element(caret).toBeVisible()
    const height = Number.parseFloat(getCaretElement().style.height)
    expect(height).toBeGreaterThan(0)
  })

  it('draws the two coincident boundary positions at one x', async () => {
    const measureLeftAt = async (text: string): Promise<number> => {
      using fixture = setupMode('hide', text)
      void fixture
      await expect.element(caret).toBeVisible()
      return new DOMMatrixReadOnly(getCaretElement().style.transform).e
    }
    const contentEdge = await measureLeftAt('foo **bold<a>** bar')
    const outerEdge = await measureLeftAt('foo **bold**<a> bar')
    expect(Math.abs(contentEdge - outerEdge)).toBeLessThanOrEqual(1)
  })

  it('is visible inside an empty paragraph', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide' } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph()))
    fixture.view.focus()
    await expect.element(caret).toBeVisible()
  })
})

describe('virtual caret next to atom marks', () => {
  const wikilink = page.getByTestId('wikilink')

  function setupFilePill(text: string): Fixture {
    const fixture = setupFixture({
      extensionOptions: {
        resolveFileLink: ({ href }) => href.startsWith('assets/'),
        markMode: 'hide',
      },
    })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph(text)))
    fixture.view.focus()
    return fixture
  }

  it('is visible at the end of a paragraph holding only a wikilink', async () => {
    using fixture = setupMode('hide', '[[note]]<a>')
    void fixture
    await expect.element(caret).toBeVisible()
  })

  it('is visible at the start of a paragraph holding only a wikilink', async () => {
    using fixture = setupMode('hide', '<a>[[note]]')
    void fixture
    await expect.element(caret).toBeVisible()
  })

  it('is visible at the end of a wikilink preceded by text', async () => {
    using fixture = setupMode('hide', 'head [[note]]<a>')
    void fixture
    await expect.element(caret).toBeVisible()
  })

  it('is visible at the start of a wikilink followed by text', async () => {
    using fixture = setupMode('hide', '<a>[[note]] tail')
    void fixture
    await expect.element(caret).toBeVisible()
  })

  it('is visible at the end of a wikilink followed by text', async () => {
    using fixture = setupMode('hide', '[[note]]<a> tail')
    void fixture
    await expect.element(caret).toBeVisible()
  })

  it('is visible between two adjacent wikilinks', async () => {
    using fixture = setupMode('hide', '[[a]]<a>[[b]]')
    void fixture
    await expect.element(caret).toBeVisible()
  })

  it('is visible at the end of a lone wikilink in show mode', async () => {
    using fixture = setupMode('show', '[[note]]<a>')
    void fixture
    await expect.element(caret).toBeVisible()
  })

  it('draws the caret flush against the wikilink label right edge', async () => {
    using fixture = setupMode('hide', 'head [[note]]<a>')
    void fixture
    await expect.element(caret).toBeVisible()
    const previewRight = () => wikilink.element().getBoundingClientRect().right
    const caretLeft = () => getCaretElement().getBoundingClientRect().left
    await expect.poll(() => Math.abs(caretLeft() - previewRight())).toBeLessThanOrEqual(2)
  })

  it('draws the caret flush against the wikilink label left edge', async () => {
    using fixture = setupMode('hide', '<a>[[note]] tail')
    void fixture
    await expect.element(caret).toBeVisible()
    const previewLeft = () => wikilink.element().getBoundingClientRect().left
    const caretLeft = () => getCaretElement().getBoundingClientRect().left
    await expect.poll(() => Math.abs(caretLeft() - previewLeft())).toBeLessThanOrEqual(2)
  })

  it('is visible at the end of a paragraph holding only a file pill', async () => {
    using fixture = setupFilePill('[report.pdf](assets/report.pdf)<a>')
    void fixture
    await expect.element(caret).toBeVisible()
  })
})

describe('virtual caret at a line-wrapped wikilink', () => {
  const wikilink = page.getByTestId('wikilink')
  const longTarget = 'a very long note name that keeps going and going '.repeat(6).trim()

  function getWikilinkFragments(): DOMRect[] {
    return Array.from(wikilink.element().getClientRects())
  }

  it('keeps the caret one line tall at the start of a paragraph holding only a wrapped wikilink', async () => {
    using fixture = setupMode('hide', `<a>[[${longTarget}]]`)
    void fixture
    await expect.element(caret).toBeVisible()
    const fragments = getWikilinkFragments()
    expect(fragments.length).toBeGreaterThanOrEqual(2)
    const caretHeight = Number.parseFloat(getCaretElement().style.height)
    expect(caretHeight).toBeLessThan(fragments[0].height * 1.5)
  })

  it('keeps the caret one line tall at the end of a paragraph holding only a wrapped wikilink', async () => {
    using fixture = setupMode('hide', `[[${longTarget}]]<a>`)
    void fixture
    await expect.element(caret).toBeVisible()
    const fragments = getWikilinkFragments()
    expect(fragments.length).toBeGreaterThanOrEqual(2)
    const lastFragment = fragments[fragments.length - 1]
    const caretHeight = Number.parseFloat(getCaretElement().style.height)
    expect(caretHeight).toBeLessThan(lastFragment.height * 1.5)
  })

  it('draws the end-of-paragraph caret on the last line fragment', async () => {
    using fixture = setupMode('hide', `[[${longTarget}]]<a>`)
    void fixture
    await expect.element(caret).toBeVisible()
    const fragments = getWikilinkFragments()
    expect(fragments.length).toBeGreaterThanOrEqual(2)
    const lastFragment = fragments[fragments.length - 1]
    const caretRect = getCaretElement().getBoundingClientRect()
    expect(Math.abs(caretRect.left - lastFragment.right)).toBeLessThanOrEqual(2)
    expect(caretRect.top).toBeGreaterThanOrEqual(lastFragment.top - 2)
  })
})

describe('virtual caret when the editor reflows', () => {
  function caretToSelectionDistance(fixture: Fixture): number {
    // The caret sits after the last character of the first paragraph.
    const text = fixture.dom.querySelector('p')?.firstChild
    if (!(text instanceof Text)) return Infinity
    const range = document.createRange()
    range.setStart(text, text.length - 1)
    range.setEnd(text, text.length)
    const glyphRect = range.getBoundingClientRect()
    const selectionRect = new DOMRect(glyphRect.right, glyphRect.top, 0, glyphRect.height)
    // The caret bar is centered on the measured x and stretched around the
    // measured rect's vertical center.
    const caretRect = getCaretElement().getBoundingClientRect()
    const horizontalDistance = Math.abs(caretRect.left + caretRect.width / 2 - selectionRect.left)
    const verticalDistance = Math.abs(
      caretRect.top + caretRect.height / 2 - (selectionRect.top + selectionRect.height / 2),
    )
    return Math.max(horizontalDistance, verticalDistance)
  }

  it('repositions when text below the caret rewraps without moving the caret line', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('short<a>'), n.paragraph('wrap and wrap '.repeat(30).trim())))
    fixture.view.dom.style.width = '380px'
    fixture.view.focus()
    await expect.element(caret).toBeVisible()
    await expect.poll(() => caretToSelectionDistance(fixture)).toBeLessThanOrEqual(2)

    fixture.view.dom.style.width = '220px'
    await expect.poll(() => caretToSelectionDistance(fixture)).toBeLessThanOrEqual(2)
  })
})

describe('virtual caret paints above code backgrounds', () => {
  function topmostAtCaretCenter(): Element | undefined {
    const caretElement = getCaretElement()
    const rect = caretElement.getBoundingClientRect()
    // `elementsFromPoint` skips `pointer-events: none` elements.
    caretElement.style.pointerEvents = 'auto'
    const top = document.elementsFromPoint(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    )[0]
    caretElement.style.pointerEvents = ''
    return top
  }

  it('stays visible inside a code block', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('line1\nline2<a>')))
    fixture.view.focus()
    await expect.element(caret).toBeVisible()
    await expect.poll(() => topmostAtCaretCenter() === caret.element()).toBe(true)
  })

  it('stays visible inside inline code', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('a `b<a>c` d')))
    fixture.view.focus()
    await expect.element(caret).toBeVisible()
    await expect.poll(() => topmostAtCaretCenter() === caret.element()).toBe(true)
  })
})

describe('virtual caret tails (hide mode)', () => {
  it('shows a right tail after a closing run', async () => {
    using fixture = setupMode('hide', 'foo **bold**<a> bar')
    void fixture
    await expect.element(caret).toHaveAttribute('data-tail', 'right')
  })

  it('shows a left tail before a closing run', async () => {
    using fixture = setupMode('hide', 'foo **bold<a>** bar')
    void fixture
    await expect.element(caret).toHaveAttribute('data-tail', 'left')
  })

  it('shows tails at the opening edges', async () => {
    {
      using fixture = setupMode('hide', 'foo <a>**bold** bar')
      void fixture
      await expect.element(caret).toHaveAttribute('data-tail', 'left')
    }
    {
      using fixture = setupMode('hide', 'foo **<a>bold** bar')
      void fixture
      await expect.element(caret).toHaveAttribute('data-tail', 'right')
    }
  })

  it('shows no tail in plain text', async () => {
    using fixture = setupMode('hide', 'hello <a>world')
    void fixture
    await expect.element(caret).toBeVisible()
    await expect.element(caret).not.toHaveAttribute('data-tail')
  })

  it('shows no tail in focus mode', async () => {
    using fixture = setupMode('focus', 'foo **bold**<a> bar')
    void fixture
    await expect.element(caret).toBeVisible()
    await expect.element(caret).not.toHaveAttribute('data-tail')
  })

  it('flips the tail while arrowing across a boundary', async () => {
    using fixture = setupMode('hide', 'foo **bold** <a>bar')
    void fixture
    await userEvent.keyboard('{ArrowLeft}')
    await expect.element(caret).toHaveAttribute('data-tail', 'right')
    await userEvent.keyboard('{ArrowLeft}')
    await expect.element(caret).toHaveAttribute('data-tail', 'left')
  })
})

// Touch modality starts on the first touch pointerdown (the vitest browser
// context has `hasTouch`, so constructing one is allowed). Under touch input
// the native caret takes over (it carries the iOS drag magnifier);
// `data-meowdown-virtual-caret` on the editor element is the observable
// switch, since it gates the `caret-color: transparent` rule.
describe('virtual caret under touch input', () => {
  function touchTheScreen(): void {
    window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }))
  }

  it('keeps the virtual caret before any touch arrives', async () => {
    using fixture = setupMode('hide', 'hello <a>world')
    void fixture
    await expect.element(caret).toBeVisible()
    await expect.element(pmRoot).toHaveAttribute('data-meowdown-virtual-caret')
  })

  it('hands a visible text position to the native caret', async () => {
    using fixture = setupMode('hide', 'hello <a>world')
    void fixture
    touchTheScreen()
    await expect.element(caret).not.toBeVisible()
    await expect.element(pmRoot).not.toHaveAttribute('data-meowdown-virtual-caret')
  })

  it('hands off to the native caret at the end of a paragraph', async () => {
    using fixture = setupMode('hide', 'hello world<a>')
    void fixture
    await expect.element(caret).toBeVisible()
    touchTheScreen()
    await expect.element(caret).not.toBeVisible()
    await expect.element(pmRoot).not.toHaveAttribute('data-meowdown-virtual-caret')
  })

  it('falls back to the virtual caret beside hidden syntax', async () => {
    using fixture = setupMode('hide', 'foo **bold**<a> bar')
    void fixture
    touchTheScreen()
    await expect.element(caret).toBeVisible()
    await expect.element(pmRoot).toHaveAttribute('data-meowdown-virtual-caret')
  })

  it('returns to the virtual caret on keyboard navigation', async () => {
    using fixture = setupMode('hide', 'hello <a>world')
    void fixture
    touchTheScreen()
    await expect.element(caret).not.toBeVisible()
    await userEvent.keyboard('{ArrowRight}')
    await expect.element(caret).toBeVisible()
    await expect.element(pmRoot).toHaveAttribute('data-meowdown-virtual-caret')
    touchTheScreen()
    await expect.element(caret).not.toBeVisible()
    await expect.element(pmRoot).not.toHaveAttribute('data-meowdown-virtual-caret')
  })

  it('leaves a range selection fully native', async () => {
    using fixture = setupMode('hide', 'hello world')
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('he<a>llo wor<b>ld')))
    touchTheScreen()
    await expect.element(caret).not.toBeVisible()
    await expect.element(pmRoot).not.toHaveAttribute('data-meowdown-virtual-caret')
  })
})

describe('virtual caret glide animation', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  function enableMotion(): void {
    const originalMatchMedia = window.matchMedia.bind(window)
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
      return originalMatchMedia(query === '(prefers-reduced-motion: reduce)' ? 'not all' : query)
    })
  }

  it('animates on Left and Right arrow keys', async () => {
    enableMotion()
    using fixture = setupMode('hide', 'hello <a>world')
    void fixture
    await expect.element(caret).toBeVisible()

    const animateSpy = vi.spyOn(getCaretElement(), 'animate')
    await userEvent.keyboard('{ArrowRight}')
    await expect.poll(() => animateSpy.mock.calls.length).toBeGreaterThanOrEqual(1)

    animateSpy.mockClear()
    await userEvent.keyboard('{ArrowLeft}')
    await expect.poll(() => animateSpy.mock.calls.length).toBeGreaterThanOrEqual(1)
  })

  it('snaps without animating when the editor reflows', async () => {
    enableMotion()
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('wrap and wrap '.repeat(12).trim()), n.paragraph('target<a>')))
    fixture.view.dom.style.width = '380px'
    fixture.view.focus()
    await expect.element(caret).toBeVisible()
    const initialTransform = getCaretElement().style.transform

    const animateSpy = vi.spyOn(getCaretElement(), 'animate')
    fixture.view.dom.style.width = '220px'
    await expect.poll(() => getCaretElement().style.transform).not.toBe(initialTransform)
    expect(animateSpy).not.toHaveBeenCalled()
  })

  it('snaps without animating on pointer clicks', async () => {
    enableMotion()
    using fixture = setupMode('hide', '<a>hello world')
    await expect.element(caret).toBeVisible()
    const initialTransform = getCaretElement().style.transform

    const animateSpy = vi.spyOn(getCaretElement(), 'animate')
    const rect = fixture.dom.getBoundingClientRect()
    await userEvent.click(pmRoot, { position: { x: rect.width - 4, y: rect.height / 2 } })
    await expect.poll(() => getCaretElement().style.transform).not.toBe(initialTransform)
    expect(animateSpy).not.toHaveBeenCalled()
  })

  it('snaps when focus mode syntax reveal pushes the caret opposite to travel', async () => {
    enableMotion()
    using fixture = setupMode('focus', 'foo **bold** <a>bar')
    void fixture
    await expect.element(caret).toBeVisible()
    const beforeX = new DOMMatrixReadOnly(getCaretElement().style.transform).e

    const animateSpy = vi.spyOn(getCaretElement(), 'animate')
    await userEvent.keyboard('{ArrowLeft}')
    await expect
      .poll(() => new DOMMatrixReadOnly(getCaretElement().style.transform).e)
      .toBeGreaterThan(beforeX)
    expect(animateSpy).not.toHaveBeenCalled()
  })

  it('glides without stretch when entering a hide-mode formatted boundary', async () => {
    enableMotion()
    using fixture = setupMode('hide', 'foo<a> **bold** bar')
    void fixture
    await expect.element(caret).toBeVisible()

    const animateSpy = vi.spyOn(getCaretElement(), 'animate')
    await userEvent.keyboard('{ArrowRight}')
    await expect.element(caret).toHaveAttribute('data-tail', 'left')
    expect(animateSpy).toHaveBeenCalledTimes(1)
    const keyframes = animateSpy.mock.calls[0]?.[0]
    expect(Array.isArray(keyframes)).toBe(true)
    if (Array.isArray(keyframes)) {
      expect(String(keyframes[4]?.transform)).not.toContain('scaleX')
    }
  })

  it('snaps when undo swaps the revealed pack in focus mode', async () => {
    enableMotion()
    using fixture = setupMode('focus', '**fo<a>o** **bar**')
    const { editor, view } = fixture
    await expect.element(caret).toBeVisible()

    await userEvent.keyboard('x')
    await expect.poll(() => fixture.selectionSnapshot).toBe('**fox┃o** **bar**')
    const afterTypeTransform = getCaretElement().style.transform

    // Move inside the second pack so it becomes the sole revealed pack.
    const posInBar = view.state.doc.textContent().indexOf('bar') + 1
    view.dispatch({ selection: GardSelection.cursor(posInBar) })
    await expect.poll(() => fixture.selectionSnapshot).toBe('**foxo** **┃bar**')
    await expect.poll(() => getCaretElement().style.transform).not.toBe(afterTypeTransform)

    const beforeTransform = getCaretElement().style.transform
    const animateSpy = vi.spyOn(getCaretElement(), 'animate')
    editor.commands.undo()
    await expect.poll(() => getCaretElement().style.transform).not.toBe(beforeTransform)
    expect(animateSpy).not.toHaveBeenCalled()
  })

  it('glides across Latin text inside an RTL focus-mode editor', async () => {
    enableMotion()
    using fixture = setupFixture({ extensionOptions: { markMode: 'focus', dir: 'rtl' } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('abc<a>def')))
    fixture.view.focus()
    await expect.element(caret).toBeVisible()

    const animateSpy = vi.spyOn(getCaretElement(), 'animate')
    await userEvent.keyboard('{ArrowRight}')
    await expect.poll(() => animateSpy.mock.calls.length).toBeGreaterThanOrEqual(1)
  })

  it('snaps when caretGlide is disabled in editor config', async () => {
    enableMotion()
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide', caretGlide: false } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('hello <a>world')))
    fixture.view.focus()
    await expect.element(caret).toBeVisible()

    const caretElement = getCaretElement()
    const animateSpy = vi.spyOn(caretElement, 'animate')
    const initialTransform = caretElement.style.transform
    await userEvent.keyboard('{ArrowRight}')
    await expect.poll(() => caretElement.style.transform).not.toBe(initialTransform)
    expect(animateSpy).not.toHaveBeenCalled()

    updateEditorConfig(editor, { caretGlide: true })
    await userEvent.keyboard('{ArrowRight}')
    await expect.poll(() => animateSpy.mock.calls.length).toBeGreaterThanOrEqual(1)

    animateSpy.mockClear()
    updateEditorConfig(editor, { caretGlide: false })
    const beforeDisabled = caretElement.style.transform
    await userEvent.keyboard('{ArrowRight}')
    await expect.poll(() => caretElement.style.transform).not.toBe(beforeDisabled)
    expect(animateSpy).not.toHaveBeenCalled()
  })

  it('keeps gliding when typing inside a revealed link URL', async () => {
    enableMotion()
    using fixture = setupMode('focus', '[docs](https://example<a>.com)')
    void fixture
    await expect.element(caret).toBeVisible()

    const animateSpy = vi.spyOn(getCaretElement(), 'animate')
    await userEvent.keyboard('a')
    await expect.poll(() => animateSpy.mock.calls.length).toBeGreaterThanOrEqual(1)

    animateSpy.mockClear()
    await userEvent.keyboard('b')
    await expect.poll(() => animateSpy.mock.calls.length).toBeGreaterThanOrEqual(1)
  })
})

function setupResizeLayout(initialWrapperWidth: number) {
  const fixture = setupFixture({ mount: false })
  const wrapper = document.createElement('div')
  wrapper.style.width = `${initialWrapperWidth}px`
  const caretLayer = document.createElement('div')
  const editorElement = document.createElement('div')
  wrapper.append(caretLayer, editorElement)
  document.body.append(wrapper)

  fixture.editor.mount(editorElement)
  fixture.editor.use(defineVirtualCaret(caretLayer))

  const { n } = fixture
  fixture.set(n.doc(n.paragraph('<a>Reflect Playground 4')))
  const { view } = fixture
  view.focus()

  return {
    wrapper,
    view,
    [Symbol.dispose]() {
      fixture.editor.unmount()
      wrapper.remove()
      fixture[Symbol.dispose]()
    },
  }
}

describe('virtual caret layout resize', () => {
  it('repositions when fluid padding-inline changes at a fixed content-box', async () => {
    using layout = setupResizeLayout(700)
    const { wrapper, view } = layout
    view.contentDOM.style.boxSizing = 'border-box'
    view.contentDOM.style.width = '100%'
    view.contentDOM.style.height = '400px'
    view.contentDOM.style.paddingInline = 'max(32px, calc((100% - 300px) / 2))'
    await expect.element(caret).toBeVisible()

    // Let the initial layout settle before measuring.
    await expect
      .poll(() => {
        const expectedLeft = view.coordsAtPos(view.state.selection.head).left
        return Math.abs(getCaretElement().getBoundingClientRect().left - expectedLeft)
      })
      .toBeLessThan(2)
    const beforeLeft = getCaretElement().getBoundingClientRect().left

    wrapper.style.width = '900px'
    await expect
      .poll(() => Math.abs(getCaretElement().getBoundingClientRect().left - (beforeLeft + 100)))
      .toBeLessThan(2)
  })

  it('repositions when a margin-centered editor shifts inside a wider parent', async () => {
    using layout = setupResizeLayout(600)
    const { wrapper, view } = layout
    view.dom.style.width = '300px'
    view.dom.style.height = '400px'
    view.dom.style.marginInline = 'auto'
    await expect.element(caret).toBeVisible()

    await expect
      .poll(() => {
        const expectedLeft = view.coordsAtPos(view.state.selection.head).left
        return Math.abs(getCaretElement().getBoundingClientRect().left - expectedLeft)
      })
      .toBeLessThan(2)
    const beforeLeft = getCaretElement().getBoundingClientRect().left

    wrapper.style.width = '800px'
    await expect
      .poll(() => Math.abs(getCaretElement().getBoundingClientRect().left - (beforeLeft + 100)))
      .toBeLessThan(2)
  })
})
