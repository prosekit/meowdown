import { noop, sleep } from '@ocavue/utils'
import type {} from '@vitest/browser-playwright'
import { describe, expect, it, vi } from 'vitest'
import { cdp, page, server, userEvent } from 'vitest/browser'
import { Mark, type Plot } from 'wordgard/doc'
import { Decoration, Widget } from 'wordgard/editor'

import { getIsComposing } from '../utils/composition.ts'
import type { EditorOptions } from '../wordgard.ts'

import { getSelectionSnapshot, setupFixture, type Fixture } from './caret-fixture.ts'

const editorRoot = page.locate('wg-content')
const wikilink = editorRoot.getByTestId('wikilink')
const imagePreview = editorRoot.getByTestId('image-preview')
const filePill = editorRoot.getByTestId('file-pill')
const priorSeparator = editorRoot.locate('[data-prior]')

// Only the Chrome DevTools Protocol can drive a real IME composition.
const cannotCompose = server.browser !== 'chromium'

async function compose(text: string): Promise<void> {
  await cdp().send('Input.imeSetComposition', {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  })
}

async function commit(text: string): Promise<void> {
  await cdp().send('Input.insertText', { text })
}

// The composed text is visible when the caret after it has a box with a height.
async function expectVisibleCaret(): Promise<void> {
  await vi.waitFor(() => {
    const range = getSelection()?.getRangeAt(0)
    expect(range?.getBoundingClientRect().height).toBeGreaterThan(0)
  })
}

function createUneditableWidget(): HTMLElement {
  const span = document.createElement('span')
  span.dataset.prior = ''
  span.contentEditable = 'false'
  span.textContent = 'w'
  return span
}

function setUserSelectText(element: Element | null): void {
  if (!(element instanceof HTMLElement)) return
  element.style.setProperty('-webkit-user-select', 'text')
  element.style.setProperty('user-select', 'text')
}

describe.skipIf(cannotCompose)('defineCompositionStart', () => {
  function setupComposition(
    build: (n: Fixture['n']) => Plot.Doc,
    extensionOptions?: EditorOptions,
  ): Fixture {
    const fixture = setupFixture({ extensionOptions })
    fixture.set(build(fixture.n))
    fixture.view.focus()
    return fixture
  }

  it('keeps a delayed composition inside the trailing strong delimiter', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('A **bold<a>** B')), {
      markMode: 'hide',
    })
    await compose('n')
    await sleep(90)
    await compose('ni')
    await sleep(90)
    expect(getSelectionSnapshot(fixture.state)).toBe('A **boldni┃** B')
    await commit('你')
    await sleep(90)
    expect(getSelectionSnapshot(fixture.state)).toBe('A **bold你┃** B')
    expect(getIsComposing()).toBe(false)
  })

  it('keeps a delayed composition after the closing strong delimiter', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('A **bold**<a> B')), {
      markMode: 'hide',
    })
    await compose('n')
    await sleep(90)
    expect(getSelectionSnapshot(fixture.state)).toBe('A **bold**n┃ B')
    await compose('ni')
    await sleep(90)
    expect(getSelectionSnapshot(fixture.state)).toBe('A **bold**ni┃ B')
    await commit('你')
    await sleep(90)
    expect(getSelectionSnapshot(fixture.state)).toBe('A **bold**你┃ B')
    expect(getIsComposing()).toBe(false)
    await compose('h')
    await sleep(90)
    await compose('hao')
    await sleep(90)
    await commit('好')
    await sleep(90)
    expect(getIsComposing()).toBe(false)
    expect(getSelectionSnapshot(fixture.state)).toBe('A **bold**你好┃ B')
    await userEvent.keyboard('x')
    expect(getSelectionSnapshot(fixture.state)).toBe('A **bold**你好x┃ B')
  })

  it('commits at a hidden strong boundary after a layout refresh', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('**<a>你好**')), { markMode: 'hide' })
    await compose('n')
    await new Promise(requestAnimationFrame)
    await compose('ni')
    fixture.view.coordsAtPos(fixture.state.selection.head)
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    await commit('你')
    expect(fixture.doc.textContent()).toBe('**你你好**')
    await userEvent.keyboard('x')
    expect(fixture.doc.textContent()).toBe('**你x你好**')
  })

  it('keeps a leading wikilink visible while composing before it', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('<a>[[Daily journal]]')))

    await compose('n')
    await compose('ni')
    await expect.element(wikilink).toBeVisible()
    await expectVisibleCaret()
    expect(fixture.view.composing).toBe(true)
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"ni┃[[Daily journal]]"`)

    await commit('你')
    await expect.element(wikilink).toBeVisible()
    expect(fixture.view.composing).toBe(false)
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"你┃[[Daily journal]]"`)
  })

  it('keeps a leading wikilink visible in a list item', async () => {
    using fixture = setupComposition((n) => {
      return n.doc(n.list({ kind: 'bullet' }, n.paragraph('<a>[[Daily journal]]')))
    })

    await compose('n')
    await compose('ni')
    await expect.element(wikilink).toBeVisible()
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"ni┃[[Daily journal]]"`)

    await commit('你')
    await expect.element(wikilink).toBeVisible()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"你┃[[Daily journal]]"`)
  })

  it('keeps a leading image preview while composing before it', async () => {
    using fixture = setupComposition((n) => {
      return n.doc(n.paragraph('<a>![alt](https://example.com/a.png)'))
    })

    await compose('n')
    await compose('ni')
    await expect.element(imagePreview).toBeInTheDocument()
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(
      `"ni┃![alt](https://example.com/a.png)"`,
    )

    await commit('你')
    await expect.element(imagePreview).toBeInTheDocument()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(
      `"你┃![alt](https://example.com/a.png)"`,
    )
  })

  it('keeps a wikilink visible while composing after a soft break', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('a\n<a>[[Daily journal]]')))

    await compose('n')
    await compose('ni')
    await expect.element(wikilink).toBeVisible()
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`
      """
      a
      ni┃[[Daily journal]]
      """
    `)

    await commit('你')
    await expect.element(wikilink).toBeVisible()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`
      """
      a
      你┃[[Daily journal]]
      """
    `)
    await userEvent.keyboard('x')
    expect(getSelectionSnapshot(fixture.state)).toBe('a\n你x┃[[Daily journal]]')
  })

  it('keeps a wikilink visible after a soft break in a list item', async () => {
    using fixture = setupComposition((n) => {
      return n.doc(n.list({ kind: 'bullet' }, n.paragraph('a\n<a>[[Daily journal]]')))
    })

    await compose('n')
    await compose('ni')
    await expect.element(wikilink).toBeVisible()
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`
      """
      a
      ni┃[[Daily journal]]
      """
    `)

    await commit('你')
    await expect.element(wikilink).toBeVisible()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`
      """
      a
      你┃[[Daily journal]]
      """
    `)
  })

  it('keeps a wikilink visible after a soft break inside bold text', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('**a\n<a>[[Daily journal]]**')))

    await compose('n')
    await compose('ni')
    await expect.element(wikilink).toBeVisible()
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(
      `
      """
      **a
      ni┃[[Daily journal]]**
      """
    `,
    )

    await commit('你')
    await expect.element(wikilink).toBeVisible()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(
      `
      """
      **a
      你┃[[Daily journal]]**
      """
    `,
    )
  })

  it('keeps an image preview while composing after a soft break', async () => {
    using fixture = setupComposition((n) => {
      return n.doc(n.paragraph('a\n<a>![alt](https://example.com/a.png)'))
    })

    await compose('n')
    await compose('ni')
    await expect.element(imagePreview).toBeInTheDocument()
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(
      `
      """
      a
      ni┃![alt](https://example.com/a.png)
      """
    `,
    )

    await commit('你')
    await expect.element(imagePreview).toBeInTheDocument()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(
      `
      """
      a
      你┃![alt](https://example.com/a.png)
      """
    `,
    )
  })

  it('keeps a file pill visible while composing after a soft break', async () => {
    using fixture = setupComposition(
      (n) => n.doc(n.paragraph('a\n<a>[report.pdf](assets/report.pdf)')),
      { resolveFileLink: ({ href }) => href.startsWith('assets/') },
    )

    await compose('n')
    await compose('ni')
    await expect.element(filePill).toBeVisible()
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(
      `
      """
      a
      ni┃[report.pdf](assets/report.pdf)
      """
    `,
    )

    await commit('你')
    await expect.element(filePill).toBeVisible()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(
      `
      """
      a
      你┃[report.pdf](assets/report.pdf)
      """
    `,
    )
  })

  it('keeps inline math intact while composing after a soft break', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('a\n<a>$x^2$')))

    await compose('n')
    await compose('ni')
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`
      """
      a
      ni┃$x^2$
      """
    `)

    await commit('你')
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`
      """
      a
      你┃$x^2$
      """
    `)
  })

  it('recovers selection when another input listener runs first', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('<a>[[Daily journal]]')))
    const controller = new AbortController()
    window.addEventListener('input', noop, { capture: true, signal: controller.signal })

    await compose('n')
    await compose('ni')
    controller.abort()
    await expect.element(wikilink).toBeVisible()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"ni┃[[Daily journal]]"`)
  })

  it('recovers selection when stored marks are already set', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('<a>[[Daily journal]]')))
    fixture.view.dispatch({ selection: { anchor: fixture.state.selection.head, marks: Mark.none } })

    await compose('n')
    await compose('ni')
    await expect.element(wikilink).toBeVisible()
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"ni┃[[Daily journal]]"`)

    await commit('你')
    await expect.element(wikilink).toBeVisible()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"你┃[[Daily journal]]"`)
  })

  it('recovers selection when an earlier paragraph has a separator', async () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    const widget = Widget.create({ render: createUneditableWidget })
    editor.install(
      Decoration.Point.source.of((state) => {
        return Decoration.Point.set((add) => {
          if (state.doc.length > 3) add(Decoration.Point.widget(widget, { side: 1 }), 2)
        })
      }),
    )
    fixture.set(n.doc(n.paragraph('x'), n.paragraph('<a>[[Daily journal]]')))
    fixture.view.focus()

    await expect.element(priorSeparator).toBeInTheDocument()

    await compose('n')
    await compose('ni')
    await expect.element(wikilink).toBeVisible()
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`
      """
      x
      ni┃[[Daily journal]]
      """
    `)

    await commit('你')
    await expect.element(wikilink).toBeVisible()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`
      """
      x
      你┃[[Daily journal]]
      """
    `)
  })

  it('recovers selection when an uneditable preview is selectable', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('<a>[[Daily journal]]')))
    const preview = wikilink.element()
    setUserSelectText(preview)
    setUserSelectText(preview.firstElementChild)

    await compose('n')
    await compose('ni')
    await expect.element(wikilink).toBeVisible()
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"ni┃[[Daily journal]]"`)

    await commit('你')
    await expect.element(wikilink).toBeVisible()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"你┃[[Daily journal]]"`)
  })
})
