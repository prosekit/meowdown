import './index.ts'

import { waitForAnimationFrame } from '@meowdown/vitest/helpers'
import { createRef } from 'react'
import { expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'

import { MarkdownEditor, type EditorHandle } from '../index.ts'

function summarize(samples: number[]) {
  const sorted = samples.toSorted((left, right) => left - right)
  return {
    count: sorted.length,
    medianMs: sorted[Math.floor(sorted.length / 2)],
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
  }
}

async function measure(paragraphs: number) {
  const markdown =
    Array.from(
      { length: paragraphs },
      (_, index) => 'Line ' + index + ' has **bold**, _emphasis_, `code` and [[Note]] text.',
    ).join('\n\n') + '\n'
  const mounts: number[] = []
  const edits: number[] = []
  const frames: number[] = []
  for (let i = 0; i < 8; i++) {
    const ref = createRef<EditorHandle>()
    let start = 0
    let frame = Promise.withResolvers<{ changed: number; rendered: number }>()
    function recordKey() {
      start = performance.now()
    }
    function recordChange() {
      const changed = performance.now()
      const { resolve } = frame
      requestAnimationFrame(() => {
        screen.container.getBoundingClientRect()
        resolve({ changed, rendered: performance.now() })
      })
    }
    await waitForAnimationFrame()
    const beforeMount = performance.now()
    const screen = await render(
      <MarkdownEditor
        handleRef={ref}
        initialSelection="end"
        initialMarkdown={markdown}
        onDocChange={recordChange}
      />,
    )
    try {
      const height = screen.container.getBoundingClientRect().height
      const mountTime = performance.now() - beforeMount
      expect(height).toBeGreaterThan(0)
      const handle = ref.current
      if (!handle) throw new Error('Missing editor handle')
      expect(handle.getMarkdown()).toBe(markdown)
      if (i > 0) mounts.push(mountTime)
      handle.focus()
      await waitForAnimationFrame()
      document.addEventListener('keydown', recordKey, { capture: true })
      const input = 'abcdefghijkl'
      for (const key of input) {
        frame = Promise.withResolvers<{ changed: number; rendered: number }>()
        start = 0
        await userEvent.keyboard(key)
        expect(start).toBeGreaterThan(0)
        const { changed, rendered } = await frame.promise
        expect(changed).toBeGreaterThanOrEqual(start)
        if (i > 0) {
          edits.push(changed - start)
          frames.push(rendered - start)
        }
      }
      expect(handle.getMarkdown()).toBe(markdown.slice(0, -1) + input + '\n')
    } finally {
      document.removeEventListener('keydown', recordKey, true)
      await screen.unmount()
    }
  }
  console.debug(
    JSON.stringify({
      paragraphs,
      mountAndLayout: summarize(mounts),
      keyToChange: summarize(edits),
      keyToFrameLayout: summarize(frames),
    }),
  )
}

it('measures editor loading and typing in a short note', async () => {
  await measure(30)
})

it('measures editor loading and typing in a large note', async () => {
  await measure(3000)
})
