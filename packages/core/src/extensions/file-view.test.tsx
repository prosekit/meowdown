import { noop } from '@ocavue/utils'
import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { setupFixture, traceKeyAt, traceKeySelection, type Fixture } from '../testing/index.ts'
import { replaceText } from '../testing/replace-text.ts'

import type { FileClickHandler } from './file-click.ts'
import type { FileInfoResolver } from './file-view.ts'
import type { FileLinkResolver } from './inline-text-to-mark-chunks.ts'
import type { LinkClickHandler } from './link-click.ts'
import type { MarkMode } from './mark-mode.ts'

const pmRoot = page.locate('.ProseMirror')
const pill = pmRoot.getByTestId('file-pill')
const pillSize = pmRoot.getByTestId('file-pill-size')

const claimAssets: FileLinkResolver = ({ href }) => href.startsWith('assets/')

// An editor claiming `assets/` links as files, rendered as pills.
function setup(
  markdown: string,
  resolveFileInfo?: FileInfoResolver,
  mode: MarkMode = 'hide',
): Fixture {
  const fixture = setupFixture({
    extensionOptions: { resolveFileLink: claimAssets, markMode: mode, resolveFileInfo },
  })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(markdown)))
  fixture.view.focus()
  return fixture
}

describe('file pill rendering', () => {
  it('renders a claimed link as a pill with its name', async () => {
    using fixture = setup('[report.pdf](assets/report.pdf)')
    await expect.element(pill).toBeInTheDocument()
    await expect.element(pill).toHaveTextContent('report.pdf')
    // The pill is a view only: the markdown text is untouched.
    expect(fixture.doc.textContent).toBe('[report.pdf](assets/report.pdf)')
  })

  it('leaves an unclaimed link as a regular link', async () => {
    using fixture = setup('[docs](https://example.com)')
    void fixture
    await expect.element(pmRoot.getByRole('link')).toBeInTheDocument()
    expect(pill.query()).toBeNull()
  })

  it('derives the file kind from the extension', async () => {
    using fixture = setup('[report.pdf](assets/report.pdf)')
    void fixture
    await expect.element(pill).toHaveAttribute('data-file-kind', 'pdf')
  })

  it('derives an archive kind case-insensitively with a query string', async () => {
    using fixture = setup('[backup](assets/backup.ZIP?v=2)')
    void fixture
    await expect.element(pill).toHaveAttribute('data-file-kind', 'archive')
  })

  it('falls back to the generic kind for an unknown extension', async () => {
    using fixture = setup('[data](assets/data.xyz)')
    void fixture
    await expect.element(pill).toHaveAttribute('data-file-kind', 'generic')
  })

  it('falls back to the generic kind without an extension', async () => {
    using fixture = setup('[data](assets/data)')
    void fixture
    await expect.element(pill).toHaveAttribute('data-file-kind', 'generic')
  })
})

describe('file pill size', () => {
  it('shows a synchronously resolved size', async () => {
    using fixture = setup('[report.pdf](assets/report.pdf)', () => ({ size: 1_400_000 }))
    void fixture
    await expect.element(pillSize).toHaveTextContent('1.4 MB')
  })

  it('fills the size in when the promise settles', async () => {
    let resolveInfo!: (info: { size: number }) => void
    const pending = new Promise<{ size: number }>((resolve) => {
      resolveInfo = resolve
    })
    using fixture = setup('[report.pdf](assets/report.pdf)', () => pending)
    void fixture
    await expect.element(pill).toBeInTheDocument()
    expect(pillSize.element().textContent).toBe('')
    resolveInfo({ size: 23_400_000 })
    await expect.element(pillSize).toHaveTextContent('23 MB')
  })

  it('leaves the size empty when the resolver returns undefined', async () => {
    using fixture = setup('[report.pdf](assets/report.pdf)', noop)
    void fixture
    await expect.element(pill).toBeInTheDocument()
    expect(pillSize.element().textContent).toBe('')
  })

  it('leaves the size empty and logs when the resolver rejects', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(noop)
    try {
      using fixture = setup('[report.pdf](assets/report.pdf)', () => {
        return Promise.reject(new Error('boom'))
      })
      void fixture
      await expect.element(pill).toBeInTheDocument()
      await vi.waitFor(() => {
        expect(consoleError).toHaveBeenCalledWith(
          '[meowdown] resolveFileInfo failed:',
          expect.any(Error),
        )
      })
      expect(pillSize.element().textContent).toBe('')
    } finally {
      consoleError.mockRestore()
    }
  })

  it('ignores an invalid size', async () => {
    using fixture = setup('[report.pdf](assets/report.pdf)', () => ({ size: -1 }))
    void fixture
    await expect.element(pill).toBeInTheDocument()
    expect(pillSize.element().textContent).toBe('')
  })
})

describe('file pill update', () => {
  it('keeps the same pill element while the name is updated', async () => {
    using fixture = setup('[report.pdf](assets/report.pdf)', undefined, 'show')
    await expect.element(pill).toHaveTextContent('report.pdf')
    const pillBefore = pill.element()
    replaceText(fixture.view, 'report.pdf', '123456.pdf')
    await expect.element(pill).toHaveTextContent('123456.pdf')
    expect(pill.element()).toBe(pillBefore)
    expect(fixture.doc.textContent).toBe('[123456.pdf](assets/report.pdf)')
  })

  it('updates the same pill element after the editor moves in the page', async () => {
    using fixture = setup('[report.pdf](assets/report.pdf)', undefined, 'show')
    await expect.element(pill).toHaveTextContent('report.pdf')
    const pillBefore = pill.element()
    const container = document.createElement('div')
    fixture.view.dom.parentElement?.append(container)
    container.append(fixture.view.dom)
    try {
      replaceText(fixture.view, 'report.pdf', '123456.pdf')
      await expect.element(pill).toHaveTextContent('123456.pdf')
      expect(pill.element()).toBe(pillBefore)
    } finally {
      container.remove()
    }
  })

  it('rebuilds the pill when the href is edited', async () => {
    const resolveFileInfo = vi.fn(() => ({ size: 1000 }))
    using fixture = setup('[report.pdf](assets/report.pdf)', resolveFileInfo, 'show')
    await expect.element(pillSize).toHaveTextContent('1 KB')
    const pillBefore = pill.element()
    replaceText(fixture.view, 'assets/report.pdf', 'assets/123456.pdf')
    await expect.element(pill).toBeInTheDocument()
    await vi.waitFor(() => {
      expect(resolveFileInfo).toHaveBeenCalledWith('assets/123456.pdf')
    })
    expect(pill.element()).not.toBe(pillBefore)
  })

  it('drops the pill when the href is edited out of the resolver claim', async () => {
    using fixture = setup('[report.pdf](assets/report.pdf)', undefined, 'show')
    await expect.element(pill).toBeInTheDocument()
    replaceText(fixture.view, 'assets/report.pdf', 'ssets/report.pdf')
    await vi.waitFor(() => {
      expect(pill.query()).toBeNull()
    })
    expect(fixture.doc.textContent).toBe('[report.pdf](ssets/report.pdf)')
  })
})

// The file link `[report.pdf](assets/report.pdf)` is one atom caret stop.
describe('file pill caret navigation', () => {
  it('ArrowRight selects the pill, then steps past into DEF', async () => {
    using fixture = setup('A<a>BC[report.pdf](assets/report.pdf)DEF')
    expect(await traceKeySelection(fixture, 'ArrowRight', 6)).toMatchInlineSnapshot(`
      [
        "A┃BC[report.pdf](assets/report.pdf)DEF",
        "AB┃C[report.pdf](assets/report.pdf)DEF",
        "ABC┃[report.pdf](assets/report.pdf)DEF",
        "ABC❰[report.pdf](assets/report.pdf)❱DEF",
        "ABC[report.pdf](assets/report.pdf)┃DEF",
        "ABC[report.pdf](assets/report.pdf)D┃EF",
        "ABC[report.pdf](assets/report.pdf)DE┃F",
      ]
    `)
  })

  it('ArrowLeft selects the pill, then collapses to its left edge', async () => {
    using fixture = setup('ABC[report.pdf](assets/report.pdf)D<a>EF')
    expect(await traceKeySelection(fixture, 'ArrowLeft', 3)).toMatchInlineSnapshot(`
      [
        "ABC[report.pdf](assets/report.pdf)D┃EF",
        "ABC[report.pdf](assets/report.pdf)┃DEF",
        "ABC❰[report.pdf](assets/report.pdf)❱DEF",
        "ABC┃[report.pdf](assets/report.pdf)DEF",
      ]
    `)
  })

  it('Backspace deletes the pill as a unit', async () => {
    expect(
      await traceKeyAt(setup, 'ABC[report.pdf](assets/report.pdf)<a>DEF', 'Backspace'),
    ).toMatchInlineSnapshot(`"ABC[report.pdf](assets/report.pdf)┃DEF  ->  ABC┃DEF"`)
  })
})

describe('file pill click callback', () => {
  function setupClickable(
    markdown: string,
    onFileClick: FileClickHandler,
    onLinkClick?: LinkClickHandler,
  ): Fixture {
    const fixture = setupFixture({
      extensionOptions: {
        resolveFileLink: claimAssets,
        markMode: 'hide',
        onFileClick,
        onLinkClick,
      },
    })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph(markdown)))
    return fixture
  }

  it('fires with the href, name, and originating MouseEvent when clicked', async () => {
    const onFileClick = vi.fn<FileClickHandler>()
    using fixture = setupClickable('[report.pdf](assets/report.pdf)', onFileClick)
    void fixture
    await expect.element(pill).toBeInTheDocument()
    await userEvent.click(pill)
    await vi.waitFor(() => {
      expect(onFileClick).toHaveBeenCalledWith(
        expect.objectContaining({ href: 'assets/report.pdf', name: 'report.pdf' }),
      )
    })
    expect(onFileClick.mock.calls[0][0].event).toBeInstanceOf(MouseEvent)
  })

  it('does not fire when plain text is clicked', async () => {
    const onFileClick = vi.fn<FileClickHandler>()
    using fixture = setupClickable('hello [report.pdf](assets/report.pdf)', onFileClick)
    void fixture
    await expect.element(pill).toBeInTheDocument()
    await userEvent.click(pmRoot.getByText('hello', { exact: false }))
    expect(onFileClick).not.toHaveBeenCalled()
  })

  it('does not fire onLinkClick for a pill click, and keeps it for regular links', async () => {
    const onFileClick = vi.fn<FileClickHandler>()
    const onLinkClick = vi.fn<LinkClickHandler>()
    using fixture = setupClickable(
      '[report.pdf](assets/report.pdf) and [docs](https://example.com)',
      onFileClick,
      onLinkClick,
    )
    void fixture
    await expect.element(pill).toBeInTheDocument()
    await userEvent.click(pill)
    await vi.waitFor(() => expect(onFileClick).toHaveBeenCalledTimes(1))
    expect(onLinkClick).not.toHaveBeenCalled()

    await userEvent.click(pmRoot.getByRole('link'))
    await vi.waitFor(() => expect(onLinkClick).toHaveBeenCalledTimes(1))
    expect(onFileClick).toHaveBeenCalledTimes(1)
  })

  it('reports each adjacent pill by its own href and name', async () => {
    const onFileClick = vi.fn<FileClickHandler>()
    using fixture = setupClickable('[a.pdf](assets/a.pdf)[b.zip](assets/b.zip)', onFileClick)
    void fixture
    // `getByTitle` finds the pill preview alone; the raw source text in the
    // content holder would also match `getByText`.
    await expect.element(pmRoot.getByTitle('a.pdf')).toBeInTheDocument()
    await userEvent.click(pmRoot.getByTitle('a.pdf'))
    await userEvent.click(pmRoot.getByTitle('b.zip'))
    await vi.waitFor(() => expect(onFileClick).toHaveBeenCalledTimes(2))
    expect(onFileClick.mock.calls.map(([payload]) => payload.href)).toEqual([
      'assets/a.pdf',
      'assets/b.zip',
    ])
    expect(onFileClick.mock.calls.map(([payload]) => payload.name)).toEqual(['a.pdf', 'b.zip'])
  })
})
