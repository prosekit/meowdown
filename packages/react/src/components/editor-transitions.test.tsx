import '../testing/index.ts'

import { createRef } from 'react'
import { beforeEach, expect, it, onTestFinished } from 'vitest'
import { emulateMedia } from 'vitest-browser-commands/playwright'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import {
  LightboxImage,
  LightboxRoot,
  MarkdownEditor,
  useLightbox,
  WikilinkHoverCard,
  type EditorHandle,
} from '../index.ts'
import { hover, unhover } from '../testing/mouse.ts'

const url =
  "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='480'%20height='300'/%3E"
const markdown = '![Photo](photo.png)<!-- {"width":160,"height":100} -->'
const photo = page.getByTestId('image-preview')

beforeEach(async () => {
  onTestFinished(async () => {
    await emulateMedia({ reducedMotion: 'reduce' })
  })
  await emulateMedia({ reducedMotion: 'no-preference' })
  await expect.poll(() => matchMedia('(prefers-reduced-motion: reduce)').matches).toBe(false)
  await unhover()
})

function watchPopup(testId: string) {
  const transitions: string[] = []
  const controller = new AbortController()
  onTestFinished(() => controller.abort())
  document.addEventListener(
    'transitionrun',
    (event) => {
      const el = event.target
      if (!(el instanceof HTMLElement) || el.dataset.testid !== testId) return
      transitions.push(
        event.propertyName + ' ' + getComputedStyle(el).transitionDuration.split(',')[0],
      )
    },
    { signal: controller.signal },
  )
  return transitions
}

it.each([
  { id: 'link-popover', trigger: page.locate('.md-link') },
  { id: 'wikilink-hover-card', trigger: page.getByTestId('wikilink') },
])('fades and scales $id on hover and leave', async ({ id, trigger }) => {
  await render(
    <MarkdownEditor
      initialMarkdown="see [Web](https://example.org) and [[Note]] here"
      blockHandle={false}
    >
      <WikilinkHoverCard>{(hit) => hit.target}</WikilinkHoverCard>
    </MarkdownEditor>,
  )
  const popup = page.getByTestId(id)
  const transitions = watchPopup(id)
  await hover(trigger)
  await expect.element(popup).toHaveStyle({ opacity: '1' })
  expect(transitions.sort()).toEqual(['opacity 0.15s', 'transform 0.15s'])
  transitions.length = 0
  await unhover()
  await expect.element(popup).not.toBeInTheDocument()
  expect(transitions.sort()).toEqual(['opacity 0.1s', 'transform 0.1s'])
})

it('scales and fades the embed menu on open and Escape', async () => {
  await render(<MarkdownEditor initialMarkdown={markdown} resolveImageUrl={() => url} />)
  const popup = page.getByTestId('embed-menu-popup')
  const transitions = watchPopup('embed-menu-popup')
  await hover(photo)
  await page.getByTestId('embed-menu').click()
  await expect.element(popup).toHaveStyle({ opacity: '1' })
  expect(transitions.sort()).toEqual(['opacity 0.1s', 'scale 0.1s'])
  transitions.length = 0
  await userEvent.keyboard('{Escape}')
  await expect.element(popup).not.toBeInTheDocument()
  expect(transitions.sort()).toEqual(['opacity 0.1s', 'scale 0.1s'])
})

it('glides the selection button between endpoints on a line', async () => {
  const ref = createRef<EditorHandle>()
  await render(
    <MarkdownEditor
      handleRef={ref}
      initialMarkdown="a long line for selection"
      onSelectionMenuSearch={() => []}
    />,
  )
  const button = page.getByTestId('selection-menu-affordance')
  const transitions = watchPopup('selection-menu-affordance')
  ref.current?.focus()
  ref.current?.setSelection({ type: 'text', anchor: 1, head: 4 })
  await expect.element(button).toHaveStyle({ opacity: '1' })
  expect(transitions).toContain('opacity 0.15s')
  const from = button.element().getBoundingClientRect()
  await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}')
  await expect.poll(() => button.element().getBoundingClientRect().left).toBeGreaterThan(from.left)
  expect(button.element().getBoundingClientRect().top).toBe(from.top)
  expect(transitions).toContain('translate 0.1s')
  await userEvent.keyboard('{ArrowRight}')
  await expect.element(button).not.toBeVisible()
  expect(transitions).toContain('opacity 0.1s')
})

it('animates the code toolbar and its popup', async () => {
  await render(<MarkdownEditor initialMarkdown={'```js\nconst answer = 42\n```'} />)
  const button = page.getByTestId('code-block-menu')
  await expect.element(button).toBeInTheDocument()
  const toolbar = button.element().parentElement!
  const style = getComputedStyle(toolbar)
  expect(style.transitionDuration).toBe('0.1s')
  await hover(page.locate('pre').first())
  await expect.poll(() => style.opacity).toBe('1')
  const popup = page.getByTestId('code-block-menu-popup')
  const transitions = watchPopup('code-block-menu-popup')
  await button.click()
  await expect.element(popup).toHaveStyle({ opacity: '1' })
  expect(transitions.sort()).toEqual(['opacity 0.1s', 'scale 0.1s'])
  transitions.length = 0
  await userEvent.keyboard('{Escape}')
  await expect.element(popup).not.toBeInTheDocument()
  expect(transitions.sort()).toEqual(['opacity 0.1s', 'scale 0.1s'])
})

function Host() {
  const lightbox = useLightbox()
  return (
    <>
      <MarkdownEditor
        initialMarkdown={markdown}
        resolveImageUrl={() => url}
        onImageClick={({ element }) => {
          return lightbox.open({ type: 'image', src: url, alt: 'Photo' }, element)
        }}
      />
      <LightboxRoot lightbox={lightbox}>
        {(item) => (item.type === 'image' ? <LightboxImage item={item} /> : null)}
      </LightboxRoot>
    </>
  )
}

function zoomDuration() {
  for (const animation of document.getAnimations()) {
    const { effect } = animation
    if (
      effect instanceof KeyframeEffect &&
      effect.pseudoElement === '::view-transition-group(meowdown-lightbox-media)'
    )
      return effect.getTiming().duration
  }
}

it('zooms from a mounted editor thumbnail and returns to the same image', async () => {
  const style = document.documentElement.style
  style.setProperty('--meowdown-lightbox-duration', '600ms')
  onTestFinished(() => {
    style.removeProperty('--meowdown-lightbox-duration')
  })
  await render(<Host />)
  const img = photo.locate('img')
  await expect.element(img).toBeVisible()
  const element = img.element() as HTMLImageElement
  await img.click({ position: { x: 10, y: 10 } })
  await expect.poll(zoomDuration, { timeout: 5000 }).toBe(600)
  await expect.poll(zoomDuration, { timeout: 5000 }).toBeUndefined()
  await expect.element(page.getByRole('dialog')).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await expect.poll(zoomDuration, { timeout: 5000 }).toBe(600)
  await expect.poll(zoomDuration, { timeout: 5000 }).toBeUndefined()
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  expect(img.element()).toBe(element)
  expect(element.style.viewTransitionName).toBe('')
})
