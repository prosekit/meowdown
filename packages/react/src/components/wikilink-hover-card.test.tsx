import '../testing/index.ts'

import type { WikilinkHoverHit } from '@meowdown/core/wordgard'
import { sleep, noop } from '@ocavue/utils'
import { createRef, type ReactNode } from 'react'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { emulateMedia } from 'vitest-browser-commands/playwright'
import { render } from 'vitest-browser-react'
import { page } from 'vitest/browser'

import { hover, unhover } from '../testing/mouse.ts'
import { focusOtherWindow, OtherWindow } from '../testing/other-window.tsx'
import { resolveWikilinkAlias } from '../testing/resolve-wikilink-alias.ts'

import { WikilinkHoverCard } from './wikilink-hover-card.tsx'
import { MarkdownEditor } from './wordgard-editor.tsx'
import type { EditorHandle } from './wordgard-editor.tsx'

const pmRoot = page.locate('wg-content')
const card = page.getByTestId('wikilink-hover-card')

function HostPreviewCard() {
  return (
    <WikilinkHoverCard>
      {(hit) => <div data-testid="hover-body">Preview: {hit.target}</div>}
    </WikilinkHoverCard>
  )
}

describe('WikilinkHoverCard', () => {
  it.each(['no-preference', 'reduce'] as const)(
    'respects %s while opening and closing',
    async (reducedMotion) => {
      onTestFinished(async () => {
        await emulateMedia({ reducedMotion: 'reduce' })
      })
      await emulateMedia({ reducedMotion })
      const reduced = reducedMotion === 'reduce'
      await expect.poll(() => matchMedia('(prefers-reduced-motion: reduce)').matches).toBe(reduced)
      await unhover()
      await render(
        <MarkdownEditor initialMarkdown="see [[Note]] here" blockHandle={false}>
          <HostPreviewCard />
        </MarkdownEditor>,
      )
      const durations: string[] = []
      const controller = new AbortController()
      onTestFinished(() => controller.abort())
      document.addEventListener(
        'transitionrun',
        (event) => {
          if (
            event.propertyName !== 'opacity' ||
            !(event.target instanceof HTMLElement) ||
            event.target.dataset.testid !== 'wikilink-hover-card'
          )
            return
          durations.push(getComputedStyle(event.target).transitionDuration.split(',')[0])
        },
        { signal: controller.signal },
      )
      await hover(pmRoot.getByTestId('wikilink'))
      await expect.element(card).toHaveTextContent('Preview: Note')
      await expect.element(card).toHaveStyle({ opacity: '1' })
      await unhover()
      await expect.element(card).not.toBeInTheDocument()
      expect(durations).toEqual(reduced ? [] : ['0.15s', '0.1s'])
    },
  )

  it('opens after a 300ms delay and closes on leave', async () => {
    await unhover()
    await render(
      <MarkdownEditor initialMarkdown="see [[Note]] here" blockHandle={false}>
        <HostPreviewCard />
      </MarkdownEditor>,
    )

    await hover(pmRoot.getByTestId('wikilink'))
    await expect.element(card).not.toBeInTheDocument()
    await expect.element(card, { timeout: 1000 }).toHaveTextContent('Preview: Note')

    await unhover()
    await expect.element(card).not.toBeInTheDocument()
  })

  it('closes when the window loses focus', async () => {
    await unhover()
    await render(
      <>
        <MarkdownEditor initialMarkdown="see [[Note]] here" blockHandle={false}>
          <HostPreviewCard />
        </MarkdownEditor>
        <OtherWindow />
      </>,
    )
    await pmRoot.click({ position: { x: 1, y: 1 } })
    await hover(pmRoot.getByTestId('wikilink'))
    await expect.element(card, { timeout: 1000 }).toHaveTextContent('Preview: Note')
    focusOtherWindow()
    await expect.element(card).not.toBeInTheDocument()
  })

  it('never renders a link the pointer only passed through', async () => {
    await unhover()
    const targets: string[] = []
    const renderBody = (hit: WikilinkHoverHit) => {
      targets.push(hit.target)
      return <div data-testid="hover-body">Preview: {hit.target}</div>
    }
    await render(
      <MarkdownEditor
        initialMarkdown="[[Alpha|A wide alias]][[Beta|Another wide alias]]"
        resolveWikilink={resolveWikilinkAlias}
        blockHandle={false}
      >
        <WikilinkHoverCard>{renderBody}</WikilinkHoverCard>
      </MarkdownEditor>,
    )
    const links = pmRoot.getByTestId('wikilink')

    await hover(links.nth(0))
    await hover(links.nth(1))
    await expect.element(card, { timeout: 2000 }).toHaveTextContent('Preview: Beta')
    expect(targets).not.toContain('Alpha')
  })

  it('moves the open card to the next hovered link', async () => {
    await unhover()
    await render(
      <MarkdownEditor initialMarkdown="[[Alpha]] and [[Beta]]" blockHandle={false}>
        <HostPreviewCard />
      </MarkdownEditor>,
    )
    const links = pmRoot.getByTestId('wikilink')

    await hover(links.nth(0))
    await expect.element(card, { timeout: 1000 }).toHaveTextContent('Preview: Alpha')

    await hover(links.nth(1))
    await expect.element(card, { timeout: 1000 }).toHaveTextContent('Preview: Beta')
  })

  it('renders no card when the render prop returns null for the target', async () => {
    await unhover()
    await render(
      <MarkdownEditor initialMarkdown="[[Missing]] then [[Known]]" blockHandle={false}>
        <WikilinkHoverCard>
          {(hit) => (hit.target === 'Known' ? <div>Preview: {hit.target}</div> : null)}
        </WikilinkHoverCard>
      </MarkdownEditor>,
    )
    const links = pmRoot.getByTestId('wikilink')

    await hover(links.nth(0))
    await sleep(500)
    await expect.element(card).not.toBeInTheDocument()

    await hover(links.nth(1))
    await expect.element(card, { timeout: 1000 }).toHaveTextContent('Preview: Known')
  })

  it('opens with the resolved body of an async render function', async () => {
    await unhover()
    await render(
      <MarkdownEditor initialMarkdown="see [[Note]] here" blockHandle={false}>
        <WikilinkHoverCard>
          {async (hit) => {
            await sleep(50)
            return <div>Async preview: {hit.target}</div>
          }}
        </WikilinkHoverCard>
      </MarkdownEditor>,
    )

    await hover(pmRoot.getByTestId('wikilink'))
    await expect.element(card).not.toBeInTheDocument()
    await expect.element(card, { timeout: 2000 }).toHaveTextContent('Async preview: Note')
  })

  it('renders no card when the promise resolves to null', async () => {
    await unhover()
    await render(
      <MarkdownEditor initialMarkdown="see [[Missing]] here" blockHandle={false}>
        <WikilinkHoverCard>
          {async () => {
            await sleep(50)
            return null
          }}
        </WikilinkHoverCard>
      </MarkdownEditor>,
    )

    await hover(pmRoot.getByTestId('wikilink'))
    await sleep(600)
    await expect.element(card).not.toBeInTheDocument()
  })

  it('renders no card when the render promise rejects', async () => {
    await unhover()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(noop)
    await render(
      <MarkdownEditor initialMarkdown="see [[Broken]] here" blockHandle={false}>
        <WikilinkHoverCard>
          {async () => {
            await sleep(50)
            throw new Error('load failed')
          }}
        </WikilinkHoverCard>
      </MarkdownEditor>,
    )

    await hover(pmRoot.getByTestId('wikilink'))
    await sleep(600)
    await expect.element(card).not.toBeInTheDocument()
    expect(consoleError).toHaveBeenCalledWith(
      '[meowdown] wikilink hover card body rejected:',
      expect.any(Error),
    )
    consoleError.mockRestore()
  })

  it('discards a result that resolves after the pointer left', async () => {
    await unhover()
    let resolveBody: ((node: ReactNode) => void) | undefined
    await render(
      <MarkdownEditor initialMarkdown="see [[Note]] here" blockHandle={false}>
        <WikilinkHoverCard>
          {() => {
            return new Promise<ReactNode>((resolve) => {
              resolveBody = resolve
            })
          }}
        </WikilinkHoverCard>
      </MarkdownEditor>,
    )

    await hover(pmRoot.getByTestId('wikilink'))
    await vi.waitFor(() => expect(resolveBody).toBeDefined())
    await unhover()
    resolveBody?.(<div>Late preview</div>)
    await sleep(200)
    await expect.element(card).not.toBeInTheDocument()
  })

  it('shows only the newest target when an older promise resolves late', async () => {
    await unhover()
    const resolvers = new Map<string, (node: ReactNode) => void>()
    await render(
      <MarkdownEditor initialMarkdown="[[Alpha]] and [[Beta]]" blockHandle={false}>
        <WikilinkHoverCard>
          {(hit) => {
            return new Promise<ReactNode>((resolve) => {
              resolvers.set(hit.target, resolve)
            })
          }}
        </WikilinkHoverCard>
      </MarkdownEditor>,
    )
    const links = pmRoot.getByTestId('wikilink')

    await hover(links.nth(0))
    await vi.waitFor(() => expect(resolvers.has('Alpha')).toBe(true))
    await hover(links.nth(1))
    await vi.waitFor(() => expect(resolvers.has('Beta')).toBe(true))

    resolvers.get('Alpha')?.(<div>Preview: Alpha</div>)
    await sleep(100)
    await expect.element(card).not.toBeInTheDocument()

    resolvers.get('Beta')?.(<div>Preview: Beta</div>)
    await expect.element(card, { timeout: 1000 }).toHaveTextContent('Preview: Beta')
  })

  it('removes the card when the hovered link is deleted', async () => {
    await unhover()
    const handleRef = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={handleRef}
        initialMarkdown="before [[Note]] after"
        blockHandle={false}
      >
        <HostPreviewCard />
      </MarkdownEditor>,
    )

    await hover(pmRoot.getByTestId('wikilink'))
    await expect.element(card, { timeout: 1000 }).toBeInTheDocument()

    handleRef.current?.setMarkdown('before after')
    await expect.element(card).not.toBeInTheDocument()
  })

  it('preserves editor focus and selection and makes the popup inert', async () => {
    await unhover()
    const handleRef = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={handleRef}
        initialMarkdown="before [[Note]] after"
        blockHandle={false}
      >
        <HostPreviewCard />
      </MarkdownEditor>,
    )
    handleRef.current?.setSelection({ anchor: 2, head: 2 })
    handleRef.current?.focus()
    const activeElement = document.activeElement
    const selection = handleRef.current?.getSelection()

    await hover(pmRoot.getByTestId('wikilink'))
    await expect.element(card, { timeout: 1000 }).toBeInTheDocument()

    expect(document.activeElement).toBe(activeElement)
    expect(handleRef.current?.getSelection()).toEqual(selection)
    await expect.element(card).toHaveAttribute('inert')
  })

  it('keeps the popup inside an 8px viewport margin near the bottom-right edge', async () => {
    await unhover()
    await render(
      <div style={{ position: 'fixed', right: 0, bottom: 0, width: 180 }}>
        <MarkdownEditor initialMarkdown="[[Edge]]" blockHandle={false}>
          <HostPreviewCard />
        </MarkdownEditor>
      </div>,
    )

    await hover(pmRoot.getByTestId('wikilink'))
    await expect.element(card, { timeout: 1000 }).toBeInTheDocument()
    const rect = card.element().getBoundingClientRect()
    expect(rect.left).toBeGreaterThanOrEqual(7)
    expect(rect.top).toBeGreaterThanOrEqual(7)
    expect(rect.right).toBeLessThanOrEqual(window.innerWidth - 7)
    expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight - 7)
  })
})
