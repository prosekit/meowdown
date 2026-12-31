import '../testing/index.ts'

import { expect, it, onTestFinished } from 'vitest'
import { emulateMedia, mouse } from 'vitest-browser-commands/playwright'
import { render } from 'vitest-browser-react'
import { page, userEvent, type Locator } from 'vitest/browser'

import { MarkdownEditor } from '../index.ts'
import { hover, unhover } from '../testing/mouse.ts'

const block = page.getByTestId('block-handle')
const column = page.getByTestId('table-handle-column')
const tableMenu = page.getByTestId('table-handle-column-menu')

async function setup(reducedMotion: 'reduce' | 'no-preference', blockHandle = true) {
  onTestFinished(async () => {
    await emulateMedia({ reducedMotion: 'reduce' })
  })
  await emulateMedia({ reducedMotion })
  await expect
    .poll(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
    .toBe(reducedMotion === 'reduce')
  await unhover()
  await render(
    <>
      <div>Outside editor</div>
      <MarkdownEditor
        blockHandle={blockHandle}
        initialMarkdown={
          'Alpha\n\nBravo\n\nCharlie\n\nDelta\n\n| A | B |\n| --- | --- |\n| one | two |'
        }
      />
    </>,
  )
  const transitions: string[] = []
  const controller = new AbortController()
  onTestFinished(() => controller.abort())
  document.addEventListener(
    'transitionrun',
    (event) => {
      if (!(event.target instanceof HTMLElement)) return
      const element = event.target
      for (const id of [
        'block-handle',
        'table-handle-column',
        'table-handle-column-menu',
        'drop-indicator',
      ]) {
        if (
          !element.matches('[data-testid="' + id + '"]') &&
          !element.querySelector('[data-testid="' + id + '"]')
        )
          continue
        transitions.push(
          [id, event.propertyName, getComputedStyle(element).transitionDuration.split(',')[0]].join(
            ' ',
          ),
        )
      }
    },
    { signal: controller.signal },
  )
  return transitions
}

async function moveTo(locator: Locator) {
  const rect = locator.element().getBoundingClientRect()
  await mouse.move(rect.left + rect.width / 2, rect.top + rect.height / 2)
}

it.each(['no-preference', 'reduce'] as const)(
  'moves and fades the block handle with %s',
  async (mode) => {
    const transitions = await setup(mode)
    await moveTo(page.getByText('Alpha'))
    await expect.element(block).toHaveStyle({ opacity: '1' })
    const start = block.element().getBoundingClientRect().top
    await moveTo(page.getByText('Delta'))
    await expect.poll(() => block.element().getBoundingClientRect().top).toBeGreaterThan(start + 30)
    await moveTo(page.getByText('Outside editor'))
    await expect.poll(() => block.query()?.getBoundingClientRect().width ?? 0).toBe(0)
    if (mode === 'reduce') expect(transitions).toEqual([])
    else {
      expect(transitions).toContain('block-handle opacity 0.1s')
      expect(transitions).toContain('block-handle scale 0.1s')
      expect(transitions).toContain('block-handle transform 0.1s')
      expect(transitions).toContain('block-handle opacity 0.15s')
    }
  },
)

it.each(['no-preference', 'reduce'] as const)(
  'moves the column handle and opens its menu with %s',
  async (mode) => {
    const transitions = await setup(mode, false)
    await moveTo(page.getByText('one'))
    await expect.element(column).toBeVisible()
    const start = column.element().getBoundingClientRect().left
    await moveTo(page.getByText('two'))
    await expect
      .poll(() => column.element().getBoundingClientRect().left)
      .toBeGreaterThan(start + 10)
    await column.click()
    await expect.element(tableMenu).toHaveStyle({ opacity: '1' })
    await userEvent.keyboard('{Escape}')
    await expect.poll(() => tableMenu.query()?.getBoundingClientRect().width ?? 0).toBe(0)
    const motion = transitions.filter(
      (value) => value.startsWith('table-') && !value.includes('background-color'),
    )
    if (mode === 'reduce') expect(motion).toEqual([])
    else {
      expect(motion).toContain('table-handle-column opacity 0.1s')
      expect(motion).toContain('table-handle-column transform 0.1s')
      expect(motion).toContain('table-handle-column-menu opacity 0.1s')
    }
  },
)

it.each(['no-preference', 'reduce'] as const)(
  'moves the block drop indicator with %s',
  async (mode) => {
    const transitions = await setup(mode)
    await hover(page.getByText('Alpha'))
    const p = await hover(page.getByTestId('block-handle-drag'))
    await mouse.down()
    try {
      await mouse.move(p.x + 30, p.y + 10)
      const indicator = page.getByTestId('drop-indicator')
      for (const name of ['Charlie', 'Delta']) {
        const point = await hover(page.getByText(name), { position: { x: 10, y: 5 } })
        await mouse.move(point.x + 1, point.y)
        await expect.element(indicator).toBeVisible()
      }
      if (mode === 'reduce') {
        expect(getComputedStyle(indicator.element()).transitionProperty).toBe('none')
        expect(transitions.some((value) => value.startsWith('drop-indicator '))).toBe(false)
      } else
        await expect
          .poll(() => {
            return transitions.some(
              (value) => value.startsWith('drop-indicator ') && value.endsWith('0.15s'),
            )
          })
          .toBe(true)
    } finally {
      await mouse.up()
    }
  },
)
