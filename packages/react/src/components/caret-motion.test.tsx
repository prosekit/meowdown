import '../testing/index.ts'

import { createRef } from 'react'
import { expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { MarkdownEditor, type EditorHandle } from '../index.ts'

async function focusEditor() {
  const ref = createRef<EditorHandle>()
  await render(
    <MarkdownEditor initialMarkdown={'first\n\nsecond'} handleRef={ref} initialSelection="start" />,
  )
  ref.current?.focus()
  const caret = page.getByTestId('virtual-caret')
  await expect.element(caret).toBeVisible()
  return caret.element() as HTMLElement
}

it('fades the caret between solid and transparent phases', async () => {
  const caret = await focusEditor()
  const blink = caret.getAnimations().find((animation) => animation instanceof CSSAnimation)
  if (!blink) throw new Error('Missing blink animation')
  await blink.ready
  blink.pause()
  expect(blink.effect?.getTiming().duration).toBe(1200)
  for (const [time, opacity] of [
    [240, 1],
    [600, 0.5],
    [900, 0],
    [1140, 0.5],
  ] as const) {
    blink.currentTime = time
    expect(Number(getComputedStyle(caret).opacity)).toBeCloseTo(opacity, 1)
  }
})

it.each([true, false])('moves vertically with reduced motion set to %s', async (reduced) => {
  const original = window.matchMedia.bind(window)
  const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    return original(
      query === '(prefers-reduced-motion: reduce)' ? (reduced ? 'all' : 'not all') : query,
    )
  })
  try {
    const caret = await focusEditor()
    const before = new DOMMatrixReadOnly(caret.style.transform).f
    const animate = vi.spyOn(caret, 'animate')
    await userEvent.keyboard('{ArrowDown}')
    await expect.poll(() => new DOMMatrixReadOnly(caret.style.transform).f).toBeGreaterThan(before)
    expect(animate.mock.calls.length > 0).toBe(!reduced)
  } finally {
    media.mockRestore()
  }
})
