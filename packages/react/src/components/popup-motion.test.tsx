import '../testing/index.ts'

import { createRef } from 'react'
import { expect, it, onTestFinished } from 'vitest'
import { emulateMedia } from 'vitest-browser-commands/playwright'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { hover, unhover } from '../testing/mouse.ts'

import { MarkdownEditor, type EditorHandle } from './wordgard-editor.tsx'

async function setMotion(reducedMotion: 'reduce' | 'no-preference') {
  onTestFinished(async () => {
    await emulateMedia({ reducedMotion: 'reduce' })
  })
  await emulateMedia({ reducedMotion })
  await expect
    .poll(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
    .toBe(reducedMotion === 'reduce')
}

for (const motion of ['no-preference', 'reduce'] as const) {
  const reduced = motion === 'reduce'
  it('positions the selection button through entry, glide and exit with ' + motion, async () => {
    await setMotion(motion)
    await unhover()
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello and welcome"
        onSelectionMenuSearch={() => []}
      />,
    )
    const handle = ref.current!
    const editor = handle.getEditor()
    handle.focus()
    handle.setSelection({ anchor: 1, head: 4 })
    const button = page.getByTestId('selection-menu-affordance')
    await expect.element(button).toBeVisible()
    const el = button.element()
    expect(getComputedStyle(el).transitionDuration).toBe(reduced ? '0s' : '0.15s, 0.15s')
    await expect.element(button).toHaveStyle({ opacity: '1' })
    const first = el.getBoundingClientRect()
    const edge = editor.coordsAtPos(4, -1)
    expect(Math.abs(first.left - edge.left)).toBeLessThan(2)
    expect(first.top).toBeGreaterThan(edge.bottom)
    await userEvent.keyboard('{Shift>}{ArrowRight}{ArrowRight}{/Shift}')
    await expect.element(button).toHaveAttribute('data-glide')
    expect(getComputedStyle(el).transitionDuration).toBe(reduced ? '0s' : '0.1s')
    const next = editor.coordsAtPos(6, -1)
    await expect.poll(() => Math.abs(el.getBoundingClientRect().left - next.left)).toBeLessThan(2)
    expect(el.getBoundingClientRect().top).toBe(first.top)
    expect(el.getBoundingClientRect().left).toBeGreaterThan(first.left)
    await userEvent.keyboard('{ArrowRight}')
    await expect.element(button).not.toBeVisible()
    expect(getComputedStyle(el).transitionDuration).toBe(reduced ? '0s' : '0.1s, 0.1s, 0.1s')
  })

  it('respects ' + motion + ' when the code toolbar appears and disappears', async () => {
    await setMotion(motion)
    await unhover()
    await render(<MarkdownEditor initialMarkdown={'```js\nconst answer = 42\n```'} />)
    const menu = page.getByTestId('code-block-menu')
    await expect.element(menu).toBeInTheDocument()
    const toolbar = menu.element().parentElement!
    const style = getComputedStyle(toolbar)
    expect(style.transitionDuration).toBe(reduced ? '0s' : '0.1s')
    await expect.poll(() => style.opacity).toBe('0')
    await hover(page.locate('wg-content pre'))
    await expect.poll(() => style.opacity).toBe('1')
    await unhover()
    await expect.poll(() => style.opacity).toBe('0')
    await hover(page.locate('wg-content pre'))
    await menu.click()
    const popup = page.getByTestId('code-block-menu-popup')
    await expect.element(popup).toBeVisible()
    await expect.element(popup).toHaveStyle({ opacity: '1' })
    expect(getComputedStyle(popup.element()).transitionDuration).toBe(reduced ? '0s' : '0.1s, 0.1s')
    await userEvent.keyboard('{Escape}')
    await expect.element(popup).not.toBeInTheDocument()
    await expect.element(menu).toHaveFocus()
  })
}
