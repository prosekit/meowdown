import '../testing/index.ts'

import type { LinkPreview } from '@meowdown/core'
import { readClipboard } from '@meowdown/vitest/clipboard'
import { isSafari } from '@meowdown/vitest/helpers'
import { sleep, noop } from '@ocavue/utils'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { hover, unhover } from '../testing/mouse.ts'
import { focusOtherWindow, OtherWindow } from '../testing/other-window.tsx'

import { MarkdownEditor } from './editor.tsx'
import type { EditorHandle } from './types.ts'

const pmRoot = page.locate('.ProseMirror')
const popover = page.getByTestId('link-popover')

describe('LinkMenu', () => {
  it('shows loading and then rich metadata', async () => {
    let resolvePreview: (preview: LinkPreview | undefined) => void = noop
    const resolver = vi.fn(() => {
      return new Promise<LinkPreview | undefined>((resolve) => {
        resolvePreview = resolve
      })
    })
    await render(
      <MarkdownEditor
        initialMarkdown="[https://example.com](https://example.com)"
        resolveLinkPreview={resolver}
      />,
    )

    await hover(pmRoot.getByRole('link', { name: 'https://example.com', exact: false }))
    await expect.element(popover.getByTestId('link-popover-loading')).toBeVisible()
    await expect.element(popover.getByRole('button', { name: 'Copy link' })).toBeVisible()
    await expect.element(popover.getByRole('button', { name: 'Remove link' })).toBeVisible()
    await hover(popover)
    resolvePreview({
      title: 'Example Domain',
      description: 'A useful example page.',
      iconSrc: 'data:image/png;base64,iVBORw0KGgo=',
    })

    await expect.element(popover.getByText('Example Domain')).toBeVisible()
    await expect.element(popover.getByText('example.com')).toBeVisible()
    await expect.element(popover.getByText('A useful example page.')).toBeVisible()
    await expect.element(popover.getByText('Replace URL with its title?')).toBeVisible()
  })

  it('drops a site icon that fails to load', async () => {
    await render(
      <MarkdownEditor
        initialMarkdown="[Example](https://example.com)"
        resolveLinkPreview={() => ({ title: 'Example Domain', iconSrc: 'data:image/png,broken' })}
      />,
    )

    await hover(pmRoot.getByRole('link', { name: 'Example', exact: false }))
    await expect.element(popover.getByText('Example Domain')).toBeVisible()
    await expect.element(popover.locate('img')).not.toBeInTheDocument()
  })

  it('clamps a long description cleanly without leaking the next line into padding', async () => {
    const description =
      'Sign in to the Stripe Dashboard to manage business payments and operations in your account. Manage payments and refunds, respond to disputes, and review payouts across all connected accounts.'
    const screen = await render(
      <MarkdownEditor
        initialMarkdown="[Stripe](https://dashboard.stripe.com)"
        resolveLinkPreview={() => {
          return Promise.resolve({
            title: 'Stripe Login | Sign in to the Stripe Dashboard',
            description,
          })
        }}
      />,
    )

    await hover(screen.getByText('Stripe'))
    const descriptionElement = popover.getByText(description)
    await expect.element(descriptionElement).toBeVisible()

    const node = descriptionElement.element()
    const computed = getComputedStyle(node)
    expect(Number.parseFloat(computed.paddingBottom)).toBe(0)
    const lineHeight = Number.parseFloat(computed.lineHeight)
    const boxHeight = node.getBoundingClientRect().height
    expect(boxHeight).toBeLessThanOrEqual(lineHeight * 3 + 2)
  })

  it('silently falls back to the URL and actions when metadata fails', async () => {
    const screen = await render(
      <MarkdownEditor
        initialMarkdown="[Docs](https://example.com)"
        resolveLinkPreview={() => Promise.reject(new Error('offline'))}
      />,
    )

    await hover(screen.getByText('Docs'))
    await expect.element(popover.getByText('https://example.com')).toBeVisible()
    await expect.element(popover.getByRole('button', { name: 'Copy link' })).toBeVisible()
    await expect.element(popover.getByRole('button', { name: 'Edit link' })).toBeVisible()
    await expect.element(popover.getByRole('button', { name: 'Remove link' })).toBeVisible()
  })

  it('keeps non-web destinations actions-only without resolving metadata', async () => {
    const resolver = vi.fn(() => ({ title: 'Never used' }))
    await render(
      <MarkdownEditor initialMarkdown="[File](file:///tmp/a.txt)" resolveLinkPreview={resolver} />,
    )

    await hover(pmRoot.getByRole('link', { name: 'File', exact: false }))
    await expect.element(popover.getByText('file:///tmp/a.txt')).toBeVisible()
    expect(resolver).not.toHaveBeenCalled()
  })

  it('ignores a stale metadata response after moving to another link', async () => {
    const pending = new Map<string, (preview: LinkPreview | undefined) => void>()
    const resolver = (href: string) => {
      return new Promise<LinkPreview | undefined>((resolve) => pending.set(href, resolve))
    }
    await render(
      <MarkdownEditor
        initialMarkdown="[First](https://first.test) and [Second](https://second.test)"
        resolveLinkPreview={resolver}
      />,
    )

    await unhover()
    await hover(pmRoot.getByRole('link', { name: 'First', exact: false }))
    await expect.element(popover.getByTestId('link-popover-loading')).toBeVisible()
    await vi.waitFor(() => expect(pending.has('https://first.test')).toBe(true))
    await hover(pmRoot.getByRole('link', { name: 'Second', exact: false }))
    await vi.waitFor(() => expect(pending.has('https://second.test')).toBe(true))
    await hover(popover)
    pending.get('https://second.test')?.({ title: 'Second title' })
    await expect.element(popover.getByText('Second title')).toBeVisible()
    pending.get('https://first.test')?.({ title: 'Stale first title' })
    await sleep(50)
    await expect.element(popover.getByText('Stale first title')).not.toBeInTheDocument()
    await expect.element(popover.getByText('Second title')).toBeVisible()
  })

  it('replaces only a URL label with the resolved title', async () => {
    const ref = createRef<EditorHandle>()
    let resolvePreview: (preview: LinkPreview | undefined) => void = noop
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="[https://example.com](https://example.com)"
        resolveLinkPreview={() => {
          return new Promise((resolve) => {
            resolvePreview = resolve
          })
        }}
      />,
    )

    await hover(pmRoot.getByRole('link', { name: 'https://example.com', exact: false }))
    await expect.element(popover.getByTestId('link-popover-loading')).toBeVisible()
    await hover(popover)
    resolvePreview({ title: 'Example Domain' })
    await popover.getByRole('button', { name: 'Replace URL with its title' }).click()
    expect(ref.current?.getMarkdown()).toContain('[Example Domain](https://example.com)')
  })

  it('does not offer title replacement for an intentional label', async () => {
    let resolvePreview: (preview: LinkPreview | undefined) => void = noop
    const screen = await render(
      <MarkdownEditor
        initialMarkdown="[My label](https://example.com)"
        resolveLinkPreview={() => {
          return new Promise((resolve) => {
            resolvePreview = resolve
          })
        }}
      />,
    )

    await hover(screen.getByText('My label'))
    await expect.element(popover.getByTestId('link-popover-loading')).toBeVisible()
    await hover(popover)
    resolvePreview({ title: 'Example Domain' })
    await expect.element(popover.getByText('Example Domain')).toBeVisible()
    await expect.element(popover.getByText('Replace URL with its title?')).not.toBeInTheDocument()
  })

  it('shows the read preview on hover and copies the href', async () => {
    const onLinkCopy = vi.fn()
    const screen = await render(
      <MarkdownEditor
        initialMarkdown="see [Docs](https://example.com) here"
        onLinkCopy={onLinkCopy}
      />,
    )
    // Focus the document first; `clipboard.writeText` rejects otherwise.
    await pmRoot.click()
    await hover(screen.getByText('Docs', { exact: false }))
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()
    await popover.getByRole('button', { name: 'Copy link' }).click()
    await vi.waitFor(() => {
      expect(onLinkCopy).toHaveBeenCalledWith({ href: 'https://example.com' })
    })
    expect((await readClipboard()).text).toBe('https://example.com')
  })

  it('anchors the preview to the link when hidden syntax ends the block', async () => {
    // The whole block is one link: the hidden `](url)` syntax reaches the block
    // boundary, so a unit-edge measurement has no visible neighbor to snap to
    // and used to collapse to a zero rect at the viewport origin.
    const label = 'export-Meters-1780294218812-20260601.xlsx'
    const screen = await render(
      <MarkdownEditor initialMarkdown={`[${label}](assets/export.xlsx)`} />,
    )
    const link = screen.getByText(label)
    await hover(link)
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()

    const linkRect = link.element().getBoundingClientRect()
    const popRect = popover.element().getBoundingClientRect()
    // Just below the link: the popover sits `sideOffset` (8px, minus rounding)
    // under the text box. An anchor measured at the baseline lands closer.
    expect(popRect.top).toBeGreaterThanOrEqual(linkRect.bottom + 7)
    expect(popRect.top).toBeLessThan(linkRect.bottom + 40)
    // ...and centered on it, not dragged toward the viewport corner.
    const linkCenter = (linkRect.left + linkRect.right) / 2
    const popCenter = (popRect.left + popRect.right) / 2
    expect(Math.abs(popCenter - linkCenter)).toBeLessThan(20)
  })

  it('anchors the preview to an angle autolink mid-line', async () => {
    // `<`/`>` are hidden syntax: a whole-unit anchor measures the collapsed
    // glyphs and sits on the baseline instead of the text box.
    await render(<MarkdownEditor initialMarkdown="see <https://www.example.com> here" />)
    const link = pmRoot.getByText('https://www.example.com')
    await hover(link)
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()

    const linkRect = link.element().getBoundingClientRect()
    const popRect = popover.element().getBoundingClientRect()
    expect(popRect.top).toBeGreaterThanOrEqual(linkRect.bottom + 7)
    expect(popRect.top).toBeLessThan(linkRect.bottom + 40)
    const linkCenter = (linkRect.left + linkRect.right) / 2
    const popCenter = (popRect.left + popRect.right) / 2
    expect(Math.abs(popCenter - linkCenter)).toBeLessThan(20)
  })

  it('anchors the preview to an angle autolink alone in its block', async () => {
    // Both unit edges sit at block boundaries next to the hidden `<`/`>`:
    // WebKit measures zero rects on both sides and used to pin the popover at
    // the viewport corner. Park the caret in the other paragraph first; the
    // initial caret at doc start sits inside the autolink and focus mode
    // reveals the brackets, masking the bug.
    await render(
      <MarkdownEditor initialMarkdown={'<https://www.example.com>\n\npark the caret here'} />,
    )
    await pmRoot.getByText('park the caret here').click()
    const link = pmRoot.getByText('https://www.example.com')
    await hover(link)
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()

    const linkRect = link.element().getBoundingClientRect()
    const popRect = popover.element().getBoundingClientRect()
    expect(popRect.top).toBeGreaterThanOrEqual(linkRect.bottom + 7)
    expect(popRect.top).toBeLessThan(linkRect.bottom + 40)
    const linkCenter = (linkRect.left + linkRect.right) / 2
    const popCenter = (popRect.left + popRect.right) / 2
    expect(Math.abs(popCenter - linkCenter)).toBeLessThan(20)
  })

  it('anchors the edit form to a selected wikilink alone in its block', async () => {
    // The wikilink source is hidden atom text (`font-size: 0`) and both
    // selection edges sit at block boundaries, so a raw-selection anchor has
    // no visible glyph to measure on either side.
    // Wide enough for the popup to center on the pill without being pushed
    // aside by the viewport edge.
    await render(<MarkdownEditor initialMarkdown="[[A rather long note title for the anchor]]" />)
    const wikilink = pmRoot.getByTestId('wikilink')
    await wikilink.click()
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}')
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByTestId('link-popover-edit')).toBeVisible()

    await vi.waitFor(() => {
      const linkRect = wikilink.element().getBoundingClientRect()
      const popRect = popover.element().getBoundingClientRect()
      expect(popRect.top).toBeGreaterThanOrEqual(linkRect.bottom + 7)
      expect(popRect.top).toBeLessThan(linkRect.bottom + 40)
      const linkCenter = (linkRect.left + linkRect.right) / 2
      const popCenter = (popRect.left + popRect.right) / 2
      expect(Math.abs(popCenter - linkCenter)).toBeLessThan(20)
    })
  })

  it('anchors the edit form to a selection ending in hidden link syntax', async () => {
    // Select-all reaches the block end behind the hidden `](url)` run, so the
    // raw-selection end edge has no visible glyph on either side; the anchor
    // must fall back to the last visible glyph before the run.
    await render(
      <MarkdownEditor initialMarkdown="read the [long linked documentation](https://example.com)" />,
    )
    const label = pmRoot.getByText('long linked documentation', { exact: false })
    await label.click()
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}')
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByTestId('link-popover-edit')).toBeVisible()

    await vi.waitFor(() => {
      const labelRect = label.element().getBoundingClientRect()
      const popRect = popover.element().getBoundingClientRect()
      expect(popRect.top).toBeGreaterThanOrEqual(labelRect.bottom + 7)
      expect(popRect.top).toBeLessThan(labelRect.bottom + 40)
      // The anchor spans the visible text: from the paragraph's first glyph to
      // the end of the label, skipping the hidden trailing syntax.
      const paragraphRect = pmRoot
        .getByText('read the', { exact: false })
        .element()
        .getBoundingClientRect()
      const anchorCenter = (paragraphRect.left + labelRect.right) / 2
      const popCenter = (popRect.left + popRect.right) / 2
      expect(Math.abs(popCenter - anchorCenter)).toBeLessThan(20)
    })
  })

  it('creates a link from a selection with Mod-k', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Docs" />)
    await screen.getByText('Docs').click()
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}')
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByTestId('link-popover-edit')).toBeVisible()
    await popover.getByTestId('link-popover-input').fill('https://example.com')
    await userEvent.keyboard('{Enter}')
    await expect.element(pmRoot.getByText('https://example.com')).toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toContain('[Docs](https://example.com)')
  })

  it('takes the destination typed straight after Mod-k on a selection', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Docs" />)
    await screen.getByText('Docs').click()
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}')
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByTestId('link-popover-edit')).toBeVisible()
    await expect
      .element(popover.getByRole('button', { name: 'Remove link' }))
      .not.toBeInTheDocument()
    await userEvent.keyboard('https://example.com{Enter}')
    expect(ref.current?.getMarkdown()).toContain('[Docs](https://example.com)')
  })

  it('keeps Save disabled until the destination is filled', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Docs" />)
    await screen.getByText('Docs').click()
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}')
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByTestId('link-popover-submit')).toBeDisabled()
    await userEvent.keyboard('{Enter}')
    await expect.element(popover.getByTestId('link-popover-edit')).toBeVisible()
    expect(ref.current?.getMarkdown()).toBe('Docs\n')
    await popover.getByTestId('link-popover-input').fill('https://example.com')
    await expect.element(popover.getByTestId('link-popover-submit')).toBeEnabled()
  })

  it('selects the destination when editing an existing link', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor handleRef={ref} initialMarkdown="[Docs](https://old.test)" />,
    )
    await hover(screen.getByText('Docs'))
    await popover.getByRole('button', { name: 'Edit link' }).click()
    await expect.element(popover.getByTestId('link-popover-input')).toHaveFocus()
    await userEvent.keyboard('https://new.test{Enter}')
    expect(ref.current?.getMarkdown()).toContain('[Docs](https://new.test)')
  })

  it('removes a link from the read preview', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor handleRef={ref} initialMarkdown="a [Docs](https://example.com) b" />,
    )
    await hover(screen.getByText('Docs', { exact: false }))
    await popover.getByRole('button', { name: 'Remove link' }).click()
    await expect.element(popover).not.toBeInTheDocument()
    const markdown = ref.current?.getMarkdown() ?? ''
    expect(markdown).toContain('a Docs b')
    expect(markdown).not.toContain('https://example.com')
  })

  it('removes a link from the edit form', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor handleRef={ref} initialMarkdown="a [Docs](https://example.com) b" />,
    )
    await hover(screen.getByText('Docs', { exact: false }))
    await popover.getByRole('button', { name: 'Edit link' }).click()
    await expect.element(popover.getByTestId('link-popover-edit')).toBeVisible()
    await popover.getByRole('button', { name: 'Remove link' }).click()
    await expect.element(popover).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toBe('a Docs b\n')
  })

  it('edits a link href from the read preview', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor handleRef={ref} initialMarkdown="[Docs](https://old.test)" />,
    )
    await hover(screen.getByText('Docs'))
    await popover.getByRole('button', { name: 'Edit link' }).click()
    await expect.element(popover.getByTestId('link-popover-edit')).toBeVisible()
    await popover.getByTestId('link-popover-input').fill('https://new.test')
    await userEvent.keyboard('{Enter}')
    await expect.element(pmRoot.getByText('https://new.test')).toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toContain('[Docs](https://new.test)')
  })

  it('keeps an authored Markdown label on a URL-only edit', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor handleRef={ref} initialMarkdown="[**bold** docs](https://old.test)" />,
    )
    await hover(pmRoot.getByRole('link', { name: 'docs', exact: false }))
    await popover.getByRole('button', { name: 'Edit link' }).click()
    await popover.getByTestId('link-popover-input').fill('https://new.test')
    await popover.getByRole('button', { name: 'Save' }).click()

    expect(ref.current?.getMarkdown()).toContain('[**bold** docs](https://new.test)')
  })

  it('edits visible text while preserving the hidden CommonMark tooltip', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor handleRef={ref} initialMarkdown={'[Docs](https://old.test "Tooltip")'} />,
    )
    await hover(screen.getByText('Docs'))
    await popover.getByRole('button', { name: 'Edit link' }).click()
    await popover.getByTestId('link-popover-text-input').fill('New docs')
    await popover.getByTestId('link-popover-input').fill('https://new.test')
    await popover.getByRole('button', { name: 'Save' }).click()

    expect(ref.current?.getMarkdown()).toContain('[New docs](https://new.test "Tooltip")')
  })

  it('offers page-title replacement from the keyboard edit form', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="https://example.com"
        resolveLinkPreview={() => ({ title: 'Example Domain' })}
      />,
    )
    await screen.getByText('https://example.com').click()
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByRole('button', { name: 'Use page title' })).toBeVisible()
    await popover.getByRole('button', { name: 'Use page title' }).click()
    await popover.getByRole('button', { name: 'Save' }).click()

    expect(ref.current?.getMarkdown()).toContain('[Example Domain](https://example.com)')
  })

  it('previews a bare host in the edit form via its normalized URL', async () => {
    const resolver = vi.fn(() => ({ title: 'Example Domain' }))
    await render(
      <MarkdownEditor initialMarkdown="[example.com](example.com)" resolveLinkPreview={resolver} />,
    )
    await pmRoot.getByRole('link', { name: 'example.com', exact: false }).click()
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByRole('button', { name: 'Use page title' })).toBeVisible()
    expect(resolver).toHaveBeenCalledWith('https://example.com')
  })

  it('debounces preview resolution while editing the destination', async () => {
    const resolver = vi.fn(() => ({ title: 'Resolved title' }))
    await render(
      <MarkdownEditor
        initialMarkdown="[https://old.test](https://old.test)"
        resolveLinkPreview={resolver}
      />,
    )
    await pmRoot.getByRole('link', { name: 'https://old.test', exact: false }).click()
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await vi.waitFor(() => expect(resolver).toHaveBeenCalledWith('https://old.test'))
    resolver.mockClear()

    const input = popover.getByTestId('link-popover-input')
    await input.fill('https://n')
    await input.fill('https://ne')
    await input.fill('https://new.test')
    expect(resolver).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(resolver).toHaveBeenCalledWith('https://new.test'), {
      timeout: 1_000,
    })
    expect(resolver).not.toHaveBeenCalledWith('https://n')
    expect(resolver).not.toHaveBeenCalledWith('https://ne')
  })

  it('focuses Link on Mod-k and dismisses with Escape', async () => {
    const screen = await render(<MarkdownEditor initialMarkdown="[Docs](https://example.com)" />)
    await screen.getByText('Docs').click()
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByTestId('link-popover-input')).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await expect.element(popover.getByTestId('link-popover-edit')).not.toBeInTheDocument()
    // The pointer still rests on the link: outlast its hover open delay.
    await sleep(400)
    await expect.element(popover).not.toBeInTheDocument()
  })

  it('does not reopen the preview after saving with the pointer on the link', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor handleRef={ref} initialMarkdown="[Docs](https://old.test)" />,
    )
    await screen.getByText('Docs').click()
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByTestId('link-popover-input')).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect.element(popover.getByTestId('link-popover-edit')).not.toBeInTheDocument()
    await sleep(400)
    await expect.element(popover).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toBe('[Docs](https://old.test)\n')
  })

  it('reopens a dismissed preview once the pointer leaves and returns', async () => {
    const screen = await render(
      <MarkdownEditor initialMarkdown="a [Docs](https://example.com) b" />,
    )
    const label = screen.getByText('Docs', { exact: false })
    await hover(label)
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(popover).not.toBeInTheDocument()
    await unhover()
    await hover(label)
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()
  })

  it('closes the preview when the window loses focus', async () => {
    const screen = await render(
      <>
        <MarkdownEditor initialMarkdown="a [Docs](https://example.com) b" blockHandle={false} />
        <OtherWindow />
      </>,
    )
    await pmRoot.click()
    await hover(screen.getByText('Docs', { exact: false }))
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()
    focusOtherWindow()
    await expect.element(popover).not.toBeInTheDocument()
  })

  it('closes the next preview after the window lost focus with the pointer on the popup', async () => {
    const screen = await render(
      <>
        <MarkdownEditor initialMarkdown="a [Docs](https://example.com) b" blockHandle={false} />
        <OtherWindow />
      </>,
    )
    await pmRoot.click()
    const label = screen.getByText('Docs', { exact: false })
    await hover(label)
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()
    await hover(popover)
    focusOtherWindow()
    await expect.element(popover).not.toBeInTheDocument()
    await hover(label)
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()
    await unhover()
    await expect.element(popover).not.toBeInTheDocument()
  })

  // TODO: only WebKit keeps the preview open after a click on the link itself.
  it.runIf(isSafari())('closes the preview when a click on the link opens a window', async () => {
    const screen = await render(
      <>
        <MarkdownEditor
          initialMarkdown="a [Docs](https://example.com) b"
          blockHandle={false}
          onLinkClick={focusOtherWindow}
        />
        <OtherWindow />
      </>,
    )
    const label = screen.getByText('Docs', { exact: false })
    await hover(label)
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()
    await label.click()
    await expect.element(popover).not.toBeInTheDocument()
  })

  it('closes the preview when a click on its URL opens a window', async () => {
    const screen = await render(
      <>
        <MarkdownEditor
          initialMarkdown="a [Docs](https://example.com) b"
          blockHandle={false}
          onLinkClick={focusOtherWindow}
        />
        <OtherWindow />
      </>,
    )
    await pmRoot.click()
    await hover(screen.getByText('Docs', { exact: false }))
    await popover.getByRole('link', { name: 'https://example.com' }).click()
    await expect.element(popover).not.toBeInTheDocument()
  })

  it('opens no preview when a quick click on the link opens a window', async () => {
    const screen = await render(
      <>
        <MarkdownEditor
          initialMarkdown="a [Docs](https://example.com) b"
          blockHandle={false}
          onLinkClick={focusOtherWindow}
        />
        <OtherWindow />
      </>,
    )
    await unhover()
    await screen.getByText('Docs', { exact: false }).click()
    // Outlast the hover open delay.
    await sleep(400)
    await expect.element(popover).not.toBeInTheDocument()
  })

  it('opens no preview for a link that the closed popup covered', async () => {
    const label = 'A long label that the popup covers'
    const screen = await render(
      <>
        <MarkdownEditor
          initialMarkdown={`[Docs](https://example.com)\n\n[${label}](https://a.test)\n\n[${label}](https://b.test)`}
          blockHandle={false}
        />
        <OtherWindow />
      </>,
    )
    await pmRoot.click()
    await hover(screen.getByText('Docs', { exact: false }))
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()
    const popupRect = popover.element().getBoundingClientRect()
    const covered = pmRoot.getByRole('link', { name: label, exact: false }).nth(0)
    const coveredRect = covered.element().getBoundingClientRect()
    const x = coveredRect.x + 20
    const y = coveredRect.y + coveredRect.height / 2
    expect(popover.element().contains(document.elementFromPoint(x, y))).toBe(true)
    await hover(popover, { position: { x: x - popupRect.x, y: y - popupRect.y } })
    focusOtherWindow()
    await expect.element(popover).not.toBeInTheDocument()
    // Outlast the hover open delay. WebKit fires the `mouseover` late.
    await sleep(600)
    await expect.element(popover).not.toBeInTheDocument()
  })

  it('does not resolve previews of links hovered while editing', async () => {
    const resolver = vi.fn(() => ({ title: 'Resolved title' }))
    await render(
      <MarkdownEditor
        initialMarkdown="[Docs](https://docs.test) and [Blog](https://blog.test)"
        resolveLinkPreview={resolver}
      />,
    )
    await pmRoot.getByRole('link', { name: 'Docs', exact: false }).click()
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByTestId('link-popover-edit')).toBeVisible()
    await hover(pmRoot.getByRole('link', { name: 'Blog', exact: false }))
    await sleep(400)
    await expect.element(popover.getByTestId('link-popover-edit')).toBeVisible()
    expect(resolver).not.toHaveBeenCalledWith('https://blog.test')
  })

  it('keeps reference links read-only in the preview and Mod-k flow', async () => {
    const ref = createRef<EditorHandle>()
    const markdown = '[Docs][doc]\n\n[doc]: https://example.com'
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown={markdown} />)
    const label = screen.getByText('Docs')

    await hover(label)
    await expect.element(popover.getByTestId('link-popover-info')).toBeVisible()
    await expect.element(popover.locate('a')).toHaveAttribute('href', 'https://example.com')
    await expect.element(popover.getByRole('button', { name: 'Edit link' })).not.toBeInTheDocument()
    await expect
      .element(popover.getByRole('button', { name: 'Remove link' }))
      .not.toBeInTheDocument()

    await label.click()
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    await expect.element(popover.getByTestId('link-popover-edit')).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toBe(markdown + '\n')
  })

  it('keeps preview and copy available in a read-only editor', async () => {
    const onLinkCopy = vi.fn()
    const screen = await render(
      <MarkdownEditor
        initialMarkdown="[Docs](https://example.com)"
        readOnly
        onLinkCopy={onLinkCopy}
        resolveLinkPreview={() => ({ title: 'Example docs' })}
      />,
    )

    await hover(screen.getByText('Docs'))
    await expect.element(popover.getByText('Example docs')).toBeVisible()
    await expect.element(popover.getByRole('button', { name: 'Copy link' })).toBeVisible()
    await expect.element(popover.getByRole('button', { name: 'Edit link' })).not.toBeInTheDocument()
    await expect
      .element(popover.getByRole('button', { name: 'Remove link' }))
      .not.toBeInTheDocument()
  })
})
