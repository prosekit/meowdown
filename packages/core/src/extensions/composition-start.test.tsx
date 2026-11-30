import type { EditorNode } from '@prosekit/pm/model'
import type {} from '@vitest/browser-playwright'
import { describe, expect, it, vi } from 'vitest'
import { cdp, page, server } from 'vitest/browser'

import { getSelectionSnapshot, setupFixture, type Fixture } from '../testing/index.ts'

const pmRoot = page.locate('.ProseMirror')
const wikilink = pmRoot.getByTestId('wikilink')
const imagePreview = pmRoot.getByTestId('image-preview')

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

describe.skipIf(cannotCompose)('defineCompositionStart', () => {
  function setupComposition(build: (n: Fixture['n']) => EditorNode): Fixture {
    const fixture = setupFixture()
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
})
