import { noop } from '@ocavue/utils'
import { definePlugin } from '@prosekit/core'
import type { EditorNode } from '@prosekit/pm/model'
import { Plugin } from '@prosekit/pm/state'
import { Decoration, DecorationSet } from '@prosekit/pm/view'
import type {} from '@vitest/browser-playwright'
import { describe, expect, it, vi } from 'vitest'
import { cdp, page, server } from 'vitest/browser'

import { getSelectionSnapshot, setupFixture, type Fixture } from '../testing/index.ts'

import type { EditorExtensionOptions } from './extension.ts'

const pmRoot = page.locate('.ProseMirror')
const wikilink = pmRoot.getByTestId('wikilink')
const imagePreview = pmRoot.getByTestId('image-preview')
const filePill = pmRoot.getByTestId('file-pill')
const priorSeparator = pmRoot.locate('img.ProseMirror-separator:not([mark-placeholder])')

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
    build: (n: Fixture['n']) => EditorNode,
    extensionOptions?: EditorExtensionOptions,
  ): Fixture {
    const fixture = setupFixture({ extensionOptions })
    fixture.set(build(fixture.n))
    fixture.view.focus()
    return fixture
  }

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

  it('composes in a code block that is the complete document', async () => {
    using fixture = setupComposition((n) => n.doc(n.codeBlock()))

    await compose('ni')
    await commit('你好')
    await expect.poll(() => fixture.doc.eq(fixture.n.doc(fixture.n.codeBlock('你好')))).toBe(true)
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
    fixture.view.dispatch(fixture.state.tr.setStoredMarks([]))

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
    editor.use(
      definePlugin(
        new Plugin({
          props: {
            decorations: (state) => {
              return DecorationSet.create(state.doc, [
                Decoration.widget(2, createUneditableWidget, { side: 1 }),
              ])
            },
          },
        }),
      ),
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

  it('composes inside a hidden bold unit at its content edges', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('foo **bold<a>** bar')), {
      markMode: 'hide',
    })

    await compose('n')
    await compose('ni')
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"foo **boldni⎦** bar"`)

    await commit('你')
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"foo **bold你⎦** bar"`)
    await expect.element(pmRoot.locate('strong')).toHaveTextContent('**bold你**')
  })

  it('composes after a hidden bold unit', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('foo **bold**<a> bar')), {
      markMode: 'hide',
    })

    await compose('n')
    await compose('ni')
    await expectVisibleCaret()
    await commit('你')
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"foo **bold**你┃ bar"`)
    await expect.element(pmRoot.locate('strong')).toHaveTextContent('**bold**')
  })

  it('composes in the middle of a revealed bold unit', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('**bo<a>ld**')))

    await compose('n')
    await compose('ni')
    await expectVisibleCaret()
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"**boni┃ld**"`)

    await commit('你')
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"**bo你┃ld**"`)
    await expect.element(pmRoot.locate('strong')).toHaveTextContent('**bo你ld**')
  })

  it('replaces a selection inside a bold unit', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('foo **b<a>ol<b>d**')))

    await compose('n')
    await compose('ni')
    await commit('你')
    expect(fixture.doc.textContent).toBe('foo **b你d**')
    await expect.element(pmRoot.locate('strong')).toHaveTextContent('**b你d**')
  })

  // TODO: the second composition update moves the caret behind the text that follows
  // the replaced selection.
  it.fails('keeps the caret after a composition that replaced a selection', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('foo **b<a>ol<b>d**')))

    await compose('n')
    await compose('ni')
    await commit('你')
    expect(getSelectionSnapshot(fixture.state)).toBe('foo **b你┃d**')
  })

  it('restores the text when a composition is canceled', async () => {
    using fixture = setupComposition((n) => n.doc(n.paragraph('foo **bo<a>ld**')))

    await compose('n')
    await compose('')
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"foo **bo┃ld**"`)
    await expect.element(pmRoot.locate('strong')).toHaveTextContent('**bold**')
  })
})
