import '../testing/index.ts'

import type { FileClickHandler, ImageClickHandler } from '@meowdown/core'
import type { XPostMediaClickEvent } from '@meowdown/embed/x'
import type { YouTubeVideoClickEvent } from '@meowdown/embed/youtube'
import type { XPost } from '@post-embed/types'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page } from 'vitest/browser'

import { resolveWikilinkAlias } from '../testing/resolve-wikilink-alias.ts'
import { createTweet } from '../testing/tweet-fixture.ts'
import { createXPost } from '../testing/x-post-fixture.ts'
import { createYouTubeVideo } from '../testing/youtube-fixture.ts'

import { MarkdownView } from './markdown-view.tsx'

// A photo that loads without the network: the card hides one that fails.
const PHOTO_URL =
  "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='100'%20height='100'/%3E"
import { noop, returnFalse, returnTrue } from '@ocavue/utils'

import {
  ATOM_VIEW_CLASS,
  LINK_TEXT_MARK_CLASS,
  TAG_MARK_CLASS,
  WIKILINK_VIEW_LABEL_CLASS,
} from '../class-names.ts'

import { ProseKitEditor } from './prosekit-editor.tsx'

const view = page.getByTestId('markdown-view')
const wikilink = view.getByTestId('wikilink')

function renderView(markdown: string, props: Record<string, unknown> = {}) {
  return render(
    <div data-testid="markdown-view">
      <MarkdownView markdown={markdown} {...props} />
    </div>,
  )
}

function expectEqualLineHeights(selector: string, count: number) {
  const blocks = view.locate(selector).elements()
  expect(blocks).toHaveLength(count)
  const heights = blocks.map((block) => block.getBoundingClientRect().height)
  expect(Math.min(...heights)).toBeGreaterThan(0)
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1)
}

describe('MarkdownView', () => {
  it('reserves one line for each empty paragraph', async () => {
    await renderView('First\n\n\n\nLast')
    expectEqualLineHeights('p', 4)
  })

  it('reserves one line for each empty bullet without block padding', async () => {
    await renderView('- First\n-\n-\n- Last')
    view.locate('.ProseMirror').element().style.setProperty('--meowdown-block-padding', '0px')
    expectEqualLineHeights('p', 4)
  })

  it('reserves one line at the font size of each empty heading', async () => {
    await renderView('Before\n\n# Title\n\n#\n\n### Subtitle\n\n###')
    expectEqualLineHeights('h1', 2)
    expectEqualLineHeights('h3', 2)
  })

  it('numbers an ordered list from its start number, like the editor', async () => {
    const markdown = '3. Three\n4. Four'
    await renderView(markdown)
    await render(
      <div data-testid="editor">
        <ProseKitEditor initialMarkdown={markdown} />
      </div>,
    )
    const editorItem = page.getByTestId('editor').locate('[data-list-order="3"]')
    const viewItem = view.locate('[data-list-order="3"]')
    await expect.element(editorItem).toBeVisible()
    await expect.element(viewItem).toBeVisible()
    expect(getComputedStyle(viewItem.element()).counterSet).toBe(
      getComputedStyle(editorItem.element()).counterSet,
    )
  })

  it('renders inline marks as rich text, not source', async () => {
    await renderView('**bold** and *italic* and `code`')
    // The bug renders these as plain `**bold**` text with no element; rich
    // rendering produces real strong/em/code elements.
    await expect.element(view.locate('strong').first()).toBeInTheDocument()
    await expect.element(view.locate('em').first()).toBeInTheDocument()
    await expect.element(view.locate('code').first()).toBeInTheDocument()
  })

  it('renders a wikilink as a chip showing the target', async () => {
    await renderView('[[Reflect Playground 4]]')
    await expect.element(wikilink).toHaveTextContent('Reflect Playground 4')
  })

  it('renders the label the host resolver splits from an alias', async () => {
    await renderView('[[target|Alias]]', { resolveWikilink: resolveWikilinkAlias })
    await expect.element(wikilink).toHaveTextContent('Alias')
  })

  it('calls onWikilinkClick with the target', async () => {
    const onWikilinkClick = vi.fn()
    await renderView('[[Note]]', { onWikilinkClick })
    await wikilink.click()
    expect(onWikilinkClick).toHaveBeenCalledTimes(1)
    expect(onWikilinkClick).toHaveBeenCalledWith(expect.objectContaining({ target: 'Note' }))
  })

  it('renders an image preview', async () => {
    await renderView('![cat](https://example.com/cat.png)')
    const img = view.getByTestId('image-preview').locate('img')
    await expect.element(img).toHaveAttribute('src', 'https://example.com/cat.png')
    await expect.element(img).toHaveAttribute('alt', 'cat')
  })

  it('applies a size comment to an image inside a link', async () => {
    await renderView('[![cat](https://example.com/cat.png)<!-- {"width":320} -->](/target)')
    const img = view.getByTestId('image-preview').locate('img')
    await expect.element(img).toHaveStyle({ width: '320px' })
  })

  it('renders a resolved wiki image with its alias and width', async () => {
    await renderView('![[assets/cat.png|120]]', {
      resolveWikiEmbed: () => ({ kind: 'image' }),
      resolveImageUrl: (src: string) => `asset://${src}`,
    })
    const img = view.getByTestId('image-preview').locate('img')
    await expect.element(img).toHaveAttribute('src', 'asset://assets/cat.png')
    await expect.element(img).toHaveAttribute('alt', 'cat.png')
    await expect.element(img).toHaveStyle({ width: '120px' })
  })

  it('renders a resolved wiki file as a pill and reports clicks', async () => {
    const onFileClick = vi.fn()
    await renderView('![[docs/report.pdf|Quarterly]]', {
      resolveWikiEmbed: () => ({ kind: 'file' }),
      resolveFileInfo: () => ({ size: 1_400_000 }),
      onFileClick,
    })
    const pill = view.getByTestId('file-pill')
    await expect.element(pill).toMatchTextContent('Quarterly')
    await expect.element(view.getByTestId('file-pill-size')).toHaveTextContent('1.4 MB')
    await pill.click()
    expect(onFileClick).toHaveBeenCalledWith(
      expect.objectContaining({ href: 'docs/report.pdf', name: 'Quarterly' }),
    )
  })

  it('renders a claimed standard Markdown file link as a pill', async () => {
    const resolveFileLink = vi.fn(({ href }: { href: string }) => href.startsWith('docs/'))
    await renderView('[Quarterly](docs/report.pdf "Report")', { resolveFileLink })

    await expect.element(view.getByTestId('file-pill')).toHaveTextContent('Quarterly')
    expect(view.element().querySelector('a')).toBeNull()
    expect(resolveFileLink).toHaveBeenCalledWith({
      href: 'docs/report.pdf',
      label: 'Quarterly',
      title: 'Report',
    })
  })

  it('leaves an unclaimed standard Markdown link as a link', async () => {
    await renderView('[Website](https://example.com)', { resolveFileLink: returnFalse })

    await expect.element(view.locate('a')).toHaveAttribute('href', 'https://example.com')
    expect(view.element().querySelector('[data-testid="file-pill"]')).toBeNull()
  })

  it('renders full, collapsed, and shortcut reference links', async () => {
    await renderView(
      '[Full][docs], [docs][], and [docs].\n\n[docs]: https://example.com "Documentation"',
    )

    const links = view.locate('a[href="https://example.com"]')
    await expect.element(links).toHaveLength(3)
    await expect.element(view).not.toMatchTextContent('[docs]:')
  })

  it('uses the first normalized reference definition', async () => {
    await renderView(
      '[Plan][ DOCS ]\n\n[docs]: https://first.example\n\n[DOCS]: https://second.example',
    )

    await expect
      .element(view.getByText('Plan', { exact: false }))
      .toHaveAttribute('href', 'https://first.example')
    await expect.element(view).not.toMatchTextContent('https://second.example')
  })

  it('renders a reference image and omits its definition', async () => {
    await renderView('![Diagram][asset]\n\n[asset]: https://example.com/diagram.png "System"')

    const image = view.getByAltText('Diagram')
    await expect.element(image).toHaveAttribute('src', 'https://example.com/diagram.png')
    await expect.element(view).not.toMatchTextContent('[asset]:')
  })

  it('resolves a definition inside a blockquote', async () => {
    await renderView('> [docs]: https://example.com\n\nRead [Docs].')

    await expect
      .element(view.getByText('Docs', { exact: false }))
      .toHaveAttribute('href', 'https://example.com')
    await expect.element(view).not.toMatchTextContent('[docs]:')
  })

  it('reports clicks from a reference link', async () => {
    const onLinkClick = vi.fn()
    await renderView('[Docs][docs]\n\n[docs]: https://example.com', { onLinkClick })

    await view.locate('a[href="https://example.com"]').click()
    expect(onLinkClick).toHaveBeenCalledWith(
      expect.objectContaining({ href: 'https://example.com' }),
    )
  })

  it('resolves metadata for a claimed standard Markdown file link', async () => {
    const resolveFileInfo = vi.fn(() => ({ size: 1_400_000 }))
    await renderView('[Quarterly](docs/report.pdf)', {
      resolveFileLink: returnTrue,
      resolveFileInfo,
    })

    await expect.element(view.getByTestId('file-pill-size')).toHaveTextContent('1.4 MB')
    expect(resolveFileInfo).toHaveBeenCalledExactlyOnceWith('docs/report.pdf')
  })

  it('keeps the pill without a size when resolveFileInfo rejects', async () => {
    const error = new Error('offline')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(noop)
    const resolveFileInfo = vi.fn(() => Promise.reject(error))
    await renderView('[Quarterly](docs/report.pdf)', {
      resolveFileLink: returnTrue,
      resolveFileInfo,
    })

    await vi.waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith('[meowdown] resolveFileInfo failed:', error)
    })
    await expect.element(view.getByTestId('file-pill-size')).toHaveTextContent('')
    consoleError.mockRestore()
  })

  it('reports clicks on a claimed standard Markdown file link', async () => {
    const onFileClick = vi.fn<FileClickHandler>()
    await renderView('[Quarterly](docs/report.pdf)', {
      resolveFileLink: returnTrue,
      onFileClick,
    })

    await view.getByTestId('file-pill').click()
    expect(onFileClick).toHaveBeenCalledWith(
      expect.objectContaining({ href: 'docs/report.pdf', name: 'Quarterly' }),
    )
    expect(onFileClick.mock.calls[0][0].event).toBeInstanceOf(MouseEvent)
  })

  it('keeps a claimed standard file pill passive when interactive is false', async () => {
    const onFileClick = vi.fn()
    await renderView('[Quarterly](docs/report.pdf)', {
      interactive: false,
      resolveFileLink: returnTrue,
      onFileClick,
    })

    const pill = view.getByTestId('file-pill')
    await expect.element(pill).toHaveTextContent('Quarterly')
    expect(view.element().querySelector('a')).toBeNull()
    await pill.click()
    expect(onFileClick).not.toHaveBeenCalled()
  })

  it('renders a resolved wiki note through the wikilink hook', async () => {
    const onWikilinkClick = vi.fn()
    await renderView('![[Projects/Plan|Launch plan]]', {
      resolveWikiEmbed: () => ({ kind: 'note' }),
      onWikilinkClick,
    })
    await expect.element(wikilink).toHaveTextContent('Launch plan')
    await wikilink.click()
    expect(onWikilinkClick).toHaveBeenCalledWith(
      expect.objectContaining({ target: 'Projects/Plan' }),
    )
  })

  it('leaves an unresolved wiki embed literal', async () => {
    await renderView('![[ambiguous.png]]', { resolveWikiEmbed: noop })
    await expect.element(view).toHaveTextContent('![[ambiguous.png]]')
    expect(view.element().querySelector(`.${ATOM_VIEW_CLASS}`)).toBeNull()
  })

  it('renders a resolved wikilink label and reports the full target', async () => {
    const onWikilinkClick = vi.fn()
    await renderView('[[Tim MacCaw // Dad]]', {
      resolveWikilink: ({ target }: { target: string }) => ({ display: target.split(' // ')[0] }),
      onWikilinkClick,
    })
    await expect.element(wikilink).toHaveTextContent('Tim MacCaw')
    await wikilink.click()
    expect(onWikilinkClick).toHaveBeenCalledWith(
      expect.objectContaining({ target: 'Tim MacCaw // Dad' }),
    )
  })

  it('renders an X post card through the default resolver', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify({ data: { ...createTweet('fetched by default'), id_str: '3001' } }),
        ),
      )
    try {
      await renderView('![](https://x.com/jack/status/3001)')
      const card = view.getByTestId('x-post-embed').locate('[data-meowdown-embed="x"]')
      await expect.element(card).toMatchTextContent('fetched by default')
      expect(fetchSpy).toHaveBeenCalledExactlyOnceWith(
        'https://react-tweet.vercel.app/api/tweet/3001',
      )
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('accepts separate resolver and media protocol props', async () => {
    const post = createXPost()
    post.media = [
      { type: 'photo', url: 'reflect-asset://saved/photo.png', width: 100, height: 100 },
    ]
    await renderView('![](https://x.com/jack/status/20)', {
      resolveXPost: () => post,
      mediaUrlProtocols: ['reflect-asset:'],
    })
    await expect
      .element(view.getByTestId('x-post-embed').locate('[data-media] img'))
      .toHaveAttribute('src', 'reflect-asset://saved/photo.png')
  })

  it('reports a clicked image with its element', async () => {
    const onImageClick = vi.fn<ImageClickHandler>()
    await renderView('![cat](cat.png)', {
      resolveImageUrl: () => PHOTO_URL,
      onImageClick,
    })
    const image = view.getByTestId('image-preview').locate('img')
    await expect.element(image).toBeInTheDocument()
    await image.click()
    expect(onImageClick).toHaveBeenCalledTimes(1)
    const payload = onImageClick.mock.calls[0][0]
    expect(payload).toMatchObject({ src: 'cat.png', alt: 'cat' })
    expect(payload.element).toBe(image.element())
  })

  it('reports a clicked X post photo', async () => {
    const post = createXPost()
    post.media = [{ type: 'photo', url: PHOTO_URL, width: 100, height: 100 }]
    const onXPostMediaClick = vi.fn((event: XPostMediaClickEvent) => event.preventDefault())
    await renderView('![](https://x.com/jack/status/20)', {
      resolveXPost: () => post,
      mediaUrlProtocols: ['data:'],
      onXPostMediaClick,
    })
    const image = view.getByTestId('x-post-embed').locate('[data-media] img')
    await expect.element(image).toBeInTheDocument()
    await image.click()
    expect(onXPostMediaClick).toHaveBeenCalledTimes(1)
    expect(onXPostMediaClick.mock.calls[0][0].detail).toMatchObject({
      index: 0,
      media: { type: 'photo', url: PHOTO_URL },
    })
  })

  it('renders an X post card from a synchronous snapshot', async () => {
    await renderView('![](https://x.com/jack/status/20)', {
      resolveXPost: () => createXPost(),
    })
    const card = view.getByTestId('x-post-embed').locate('[data-meowdown-embed="x"]')
    await expect.element(card).toMatchTextContent('just setting up my twttr')
  })

  it('shows the loading card until a promised snapshot settles', async () => {
    let settle!: (post: XPost) => void
    const pending = new Promise<XPost>((resolve) => {
      settle = resolve
    })
    await renderView('![](https://x.com/jack/status/20)', { resolveXPost: () => pending })
    const card = view.getByTestId('x-post-embed').locate('[data-meowdown-embed="x"]')
    await expect.element(card.locate('[data-fallback][data-pending]')).toBeInTheDocument()

    settle(createXPost())
    await expect.element(card).toMatchTextContent('just setting up my twttr')
    expect(card.locate('[data-pending]').query()).toBeNull()
  })

  it('renders host data even when source contains an old snapshot', async () => {
    const resolveXPost = vi.fn(() => createXPost())
    const comment = `<!-- ${JSON.stringify({ snapshot: { kind: 'x-post', data: createXPost('saved') } })} -->`
    await renderView(`![](https://x.com/jack/status/20)${comment}`, {
      resolveXPost,
    })
    const card = view.getByTestId('x-post-embed').locate('[data-meowdown-embed="x"]')
    await expect.element(card).toMatchTextContent('just setting up my twttr')
    expect(resolveXPost).toHaveBeenCalledOnce()
    expect(card.locate('[data-fallback]').query()).toBeNull()
  })

  it('resolves when the saved snapshot does not validate', async () => {
    await renderView(
      '![](https://x.com/jack/status/20)<!-- {"snapshot":{"kind":"x-post","data":{"bogus":1}}} -->',
      { resolveXPost: () => createXPost() },
    )
    const card = view.getByTestId('x-post-embed').locate('[data-meowdown-embed="x"]')
    await expect.element(card).toMatchTextContent('just setting up my twttr')
  })

  it('renders the unavailable card without a snapshot', async () => {
    await renderView('![](https://x.com/jack/status/20)', {
      resolveXPost: noop,
    })
    await expect
      .element(view.getByTestId('x-post-embed').locate('[data-fallback]'))
      .toBeInTheDocument()
  })

  it('renders a YouTube video card', async () => {
    await renderView('![](https://youtu.be/aqz-KE-bpKQ)', {
      resolveYouTubeVideo: () => createYouTubeVideo(),
    })
    const card = view.getByTestId('youtube-video-embed').locate('[data-meowdown-embed="youtube"]')
    await expect.element(card).toMatchTextContent('Big Buck Bunny')
    expect(view.locate('iframe').query()).toBeNull()
  })

  it('reports a clicked YouTube poster instead of playing in the card', async () => {
    const onYouTubeVideoClick = vi.fn((event: YouTubeVideoClickEvent) => event.preventDefault())
    await renderView('![](https://youtu.be/aqz-KE-bpKQ)<!-- {"width":320} -->', {
      resolveYouTubeVideo: () => createYouTubeVideo(),
      onYouTubeVideoClick,
    })
    await view.getByRole('button', { name: 'Play: Big Buck Bunny' }).click()
    expect(onYouTubeVideoClick).toHaveBeenCalledTimes(1)
    expect(onYouTubeVideoClick.mock.calls[0][0].detail).toMatchObject({ videoId: 'aqz-KE-bpKQ' })
    expect(view.locate('iframe').query()).toBeNull()
  })

  it('applies a persisted width to a YouTube video card', async () => {
    await renderView('![](https://youtu.be/aqz-KE-bpKQ)<!-- {"width":320} -->', {
      resolveYouTubeVideo: () => createYouTubeVideo(),
    })
    const card = view.getByTestId('youtube-video-embed').locate('[data-meowdown-embed="youtube"]')
    await expect.element(card).toMatchTextContent('Big Buck Bunny')
    expect(getComputedStyle(card.element()).width).toBe('320px')
  })

  it('omits recognized embeds before resolving images when interactive is false', async () => {
    const resolveImageUrl = vi.fn((src: string) => src)
    await renderView('![](https://x.com/jack/status/20)\n\n![](https://youtu.be/dQw4w9WgXcQ)', {
      interactive: false,
      resolveImageUrl,
    })

    expect(view.element().querySelector('iframe')).toBeNull()
    expect(resolveImageUrl).not.toHaveBeenCalled()
  })

  it('renders a passive tree when interactive is false', async () => {
    const onWikilinkClick = vi.fn()
    const onLinkClick = vi.fn()
    const onImageClick = vi.fn()
    const onFileClick = vi.fn()
    const onTaskClick = vi.fn()
    await renderView(
      '[[Note]] [Docs](https://example.com) ![cat](https://example.com/cat.png) ![[report.pdf]]\n\n![](https://x.com/jack/status/20)\n\n+ [ ] task',
      {
        interactive: false,
        resolveWikiEmbed: () => ({ kind: 'file' }),
        onWikilinkClick,
        onLinkClick,
        onImageClick,
        onFileClick,
        onTaskClick,
      },
    )

    const root = view.element()
    expect(root.querySelector('a')).toBeNull()
    expect(root.querySelector('iframe')).toBeNull()
    expect(
      root.querySelectorAll(
        'button, input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ).toHaveLength(0)
    await wikilink.click()
    await view.getByText('Docs', { exact: false }).click()
    await view.getByAltText('cat').click()
    await view.getByTestId('file-pill').click()
    expect(onWikilinkClick).not.toHaveBeenCalled()
    expect(onLinkClick).not.toHaveBeenCalled()
    expect(onImageClick).not.toHaveBeenCalled()
    expect(onFileClick).not.toHaveBeenCalled()
    expect(onTaskClick).not.toHaveBeenCalled()
  })

  it('reserves a sized box for an async image resolver, then renders the image', async () => {
    let resolve!: (url: string) => void
    const promise = new Promise<string>((res) => {
      resolve = res
    })
    await renderView('![cat](cat.png)<!-- {"width":120,"height":80} -->', {
      resolveImageUrl: () => promise,
    })
    const box = view.getByTestId('image-resizable')
    await expect.element(box).toHaveAttribute('data-loading', '')
    await expect.element(box).toHaveStyle({ width: '120px', height: '80px' })
    expect(box.locate('img').elements()).toHaveLength(0)

    resolve(PHOTO_URL)
    await expect
      .element(view.getByTestId('image-preview').locate('img'))
      .toHaveAttribute('src', PHOTO_URL)
  })

  it('highlights a code block with syntax tokens', async () => {
    await renderView('```rust\nfn main() {}\n```')
    await expect
      .element(view.locate('pre code span[style*="light-dark("]').first(), { timeout: 15000 })
      .toBeInTheDocument()
  })

  it('applies a custom mark mode to the root', async () => {
    await renderView('hello', { markMode: 'show' })
    await expect.element(view.locate('.ProseMirror')).toHaveAttribute('data-mark-mode', 'show')
  })

  it('defaults to hide mark mode', async () => {
    await renderView('hello')
    await expect.element(view.locate('.ProseMirror')).toHaveAttribute('data-mark-mode', 'hide')
  })

  it('renders headings, lists and blockquotes', async () => {
    await renderView('# Title\n\n- one\n- two\n\n> quote')
    await expect.element(view.locate('h1')).toHaveTextContent('Title')
    // flat-list renders list items as `div.prosemirror-flat-list`, like the editor.
    await expect.element(view.locate('.prosemirror-flat-list').first()).toHaveTextContent('one')
    await expect.element(view.locate('blockquote')).toHaveTextContent('quote')
  })

  it('aligns table columns', async () => {
    await renderView('| a | b | c | d |\n| :-- | :-: | --: | --- |\n| 1 | 2 | 3 | 4 |')
    const headers = view.locate('th')
    const cells = view.locate('td')
    await expect.element(headers.nth(0)).toHaveStyle({ textAlign: 'left' })
    await expect.element(headers.nth(1)).toHaveStyle({ textAlign: 'center' })
    await expect.element(headers.nth(2)).toHaveStyle({ textAlign: 'right' })
    await expect.element(headers.nth(3)).toHaveStyle({ textAlign: 'left' })
    await expect.element(cells.nth(0)).toHaveAttribute('data-align', 'left')
    await expect.element(cells.nth(1)).toHaveAttribute('data-align', 'center')
    await expect.element(cells.nth(2)).toHaveAttribute('data-align', 'right')
    await expect.element(cells.nth(3)).not.toHaveAttribute('data-align')
    await expect.element(cells.nth(1)).toHaveStyle({ textAlign: 'center' })
    await expect.element(cells.nth(2)).toHaveStyle({ textAlign: 'right' })
  })

  it('folds a collapsed bullet, like the editor', async () => {
    await renderView('+ parent\n  - child')
    await expect.element(view.locate('[data-list-collapsed]')).toMatchTextContent('parent')
    await expect.element(view.getByText('child')).not.toBeVisible()
  })

  it('renders a collapsed bullet expanded with expandCollapsed', async () => {
    await renderView('+ parent\n  - child', { expandCollapsed: true })
    await expect.element(view.getByText('child')).toBeVisible()
    await expect.element(view.locate('[data-list-collapsed]')).not.toBeInTheDocument()
  })

  it('expands collapsed bullets at every depth', async () => {
    await renderView('+ parent\n  + middle\n    - leaf', { expandCollapsed: true })
    await expect.element(view.getByText('leaf')).toBeVisible()
    await expect.element(view.locate('[data-list-collapsed]')).not.toBeInTheDocument()
  })

  it('keeps a circle task round under expandCollapsed', async () => {
    await renderView('+ [ ] task\n  - child', { expandCollapsed: true })
    const circleTask = view.locate('[data-list-marker="+"]')
    await expect.element(circleTask.locate('input[type="checkbox"]')).toBeInTheDocument()
    await expect.element(view.getByText('child')).toBeVisible()
  })

  it('renders truncated markdown without throwing', async () => {
    await renderView('foo [[Bar and a **bold')
    await expect.element(view).toMatchTextContent('foo')
  })

  it('renders task checkboxes with their checked state', async () => {
    await renderView('+ [ ] open\n+ [x] done')
    const boxes = view.locate('input[type="checkbox"]')
    await expect.element(boxes.first()).not.toBeChecked()
    await expect.element(boxes.last()).toBeChecked()
  })

  it('calls onTaskClick with the document-order index and task facts', async () => {
    const onTaskClick = vi.fn()
    await renderView('+ [ ] first\n+ [x] **second** [[Note]]\n- [ ] square', { onTaskClick })
    await view.locate('input[type="checkbox"]').nth(1).click()
    expect(onTaskClick).toHaveBeenCalledTimes(1)
    expect(onTaskClick).toHaveBeenCalledWith(
      expect.objectContaining({
        index: 1,
        checked: true,
        marker: '+',
        text: '**second** [[Note]]',
      }),
    )
    await view.locate('input[type="checkbox"]').nth(2).click()
    expect(onTaskClick).toHaveBeenLastCalledWith(
      expect.objectContaining({ index: 2, checked: false, marker: '-', text: 'square' }),
    )
  })

  it('numbers a nested task after its parent, in document order', async () => {
    const onTaskClick = vi.fn()
    await renderView('+ [ ] parent\n  + [ ] child\n+ [ ] after', { onTaskClick })
    await view.locate('input[type="checkbox"]').nth(1).click()
    expect(onTaskClick).toHaveBeenCalledWith(expect.objectContaining({ index: 1, text: 'child' }))
    await view.locate('input[type="checkbox"]').nth(2).click()
    expect(onTaskClick).toHaveBeenLastCalledWith(
      expect.objectContaining({ index: 2, text: 'after' }),
    )
  })

  it('never flips a clicked checkbox itself', async () => {
    const onTaskClick = vi.fn()
    await renderView('+ [ ] open', { onTaskClick })
    const box = view.locate('input[type="checkbox"]')
    await expect.element(box, { timeout: 2000 }).not.toBeChecked()
    expect(onTaskClick).toHaveBeenCalledTimes(0)
    await box.click()
    await expect.element(box, { timeout: 2000 }).not.toBeChecked()
    expect(onTaskClick).toHaveBeenCalledTimes(1)
  })

  it('keeps checkboxes inert without an onTaskClick handler', async () => {
    await renderView('+ [x] done')
    const box = view.locate('input[type="checkbox"]')
    await box.click()
    await expect.element(box).toBeChecked()
  })

  it('re-seats checkbox state when the markdown prop changes', async () => {
    const screen = await renderView('+ [ ] task')
    const box = view.locate('input[type="checkbox"]')
    await expect.element(box).not.toBeChecked()
    await screen.rerender(
      <div data-testid="markdown-view">
        <MarkdownView markdown="+ [x] task" />
      </div>,
    )
    await expect.element(box).toBeChecked()
  })

  it('updates when the markdown prop changes', async () => {
    const screen = await renderView('first')
    await expect.element(view).toHaveTextContent('first')
    await screen.rerender(
      <div data-testid="markdown-view">
        <MarkdownView markdown="second" />
      </div>,
    )
    await expect.element(view).toHaveTextContent('second')
  })

  it('renders paragraph marks with external reference definitions', async () => {
    await renderView('# **first\nsecond** [link][ref]', {
      singleParagraph: true,
      referenceDefinitions: new Map([
        ['REF', { key: 'REF', href: 'https://example.com', title: '' }],
      ]),
    })
    await expect.element(view.locate('p')).toHaveTextContent('# **first second** [link][ref]')
    await expect.element(view.locate('strong')).toHaveTextContent('**first second**')
    await expect.element(view.getByRole('link')).toHaveAttribute('href', 'https://example.com')
  })

  it('keeps definition-looking paragraph content visible', async () => {
    await renderView('[ref]: https://example.com', { singleParagraph: true })
    await expect.element(view.locate('p')).toHaveTextContent('[ref]: https://example.com')
  })

  it('keeps local definitions ahead of supplied context in a full document', async () => {
    await renderView('[ref]: https://example.com/local\n\n[label][ref]', {
      referenceDefinitions: new Map([
        ['REF', { key: 'REF', href: 'https://example.com/external', title: '' }],
      ]),
    })
    await expect
      .element(view.getByRole('link'))
      .toHaveAttribute('href', 'https://example.com/local')
  })

  it('refreshes inline links when the containing note definitions change', async () => {
    const screen = await renderView('[label][ref]', {
      singleParagraph: true,
      referenceDefinitions: new Map([
        ['REF', { key: 'REF', href: 'https://example.com/old', title: '' }],
      ]),
    })
    await expect.element(view.getByRole('link')).toHaveAttribute('href', 'https://example.com/old')
    await screen.rerender(
      <div data-testid="markdown-view">
        <MarkdownView
          markdown="[label][ref]"
          singleParagraph
          referenceDefinitions={
            new Map([['REF', { key: 'REF', href: 'https://example.com/new', title: '' }]])
          }
        />
      </div>,
    )
    await expect.element(view.getByRole('link')).toHaveAttribute('href', 'https://example.com/new')
  })
})

describe('MarkdownView block memoization', () => {
  it('parses only the block that changed when the markdown grows', async () => {
    const resolveWikilink = vi.fn(resolveWikilinkAlias)
    const screen = await renderView('[[target|Alias]]\n\nfirst', { resolveWikilink })
    await expect.element(wikilink).toHaveTextContent('Alias')
    const parses = resolveWikilink.mock.calls.length
    await screen.rerender(
      <div data-testid="markdown-view">
        <MarkdownView
          markdown={'[[target|Alias]]\n\nfirst\n\nsecond'}
          resolveWikilink={resolveWikilink}
        />
      </div>,
    )
    await expect.element(view.locate('p').last()).toHaveTextContent('second')
    expect(resolveWikilink).toHaveBeenCalledTimes(parses)
  })

  it('keeps task indexes document-wide when a task list appears before an unchanged one', async () => {
    const onTaskClick = vi.fn()
    const screen = await renderView('intro\n\n- [ ] later', { onTaskClick })
    await expect.element(view.locate('input[type="checkbox"]')).toBeInTheDocument()
    await screen.rerender(
      <div data-testid="markdown-view">
        <MarkdownView markdown={'- [ ] earlier\n\n- [ ] later'} onTaskClick={onTaskClick} />
      </div>,
    )
    await view.locate('input[type="checkbox"]').nth(1).click()
    expect(onTaskClick).toHaveBeenCalledWith(expect.objectContaining({ index: 1, text: 'later' }))
  })

  it('resolves a reference in an unchanged block when its definition arrives later', async () => {
    const screen = await renderView('See [docs].\n\nfiller')
    await expect.element(view.locate('p').first()).toHaveTextContent('See [docs].')
    expect(view.element().querySelector('a')).toBeNull()
    await screen.rerender(
      <div data-testid="markdown-view">
        <MarkdownView markdown={'See [docs].\n\nfiller\n\n[docs]: https://example.com'} />
      </div>,
    )
    await expect.element(view.locate('a')).toHaveAttribute('href', 'https://example.com')
  })

  it('re-renders a block the appended source merges into', async () => {
    const screen = await renderView('title')
    await expect.element(view.locate('p')).toHaveTextContent('title')
    await screen.rerender(
      <div data-testid="markdown-view">
        <MarkdownView markdown={'title\n==='} />
      </div>,
    )
    await expect.element(view.locate('h1')).toHaveTextContent('title')
  })
})

// Strip editor-only attributes and sort the rest, so two DOM subtrees compare
// equal regardless of attribute order or ProseMirror's editing affordances.
function canonicalize(root: Element): string {
  const SKIP = new Set([
    'contenteditable',
    'translate',
    'draggable',
    'spellcheck',
    'autocorrect',
    'autocapitalize',
    'writingsuggestions',
    'tabindex',
    'readonly',
  ])
  const walk = (node: ChildNode): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ''
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const el = node as Element
    const attrs = Array.from(el.attributes)
      .filter((attr) => !SKIP.has(attr.name) && !(attr.name === 'class' && attr.value === ''))
      // A style attribute set from an HTML string keeps its original spacing,
      // while one round-tripped through the DOM is reformatted; KaTeX output
      // hits both paths, so compare styles whitespace-free.
      .map((attr) => {
        const value = attr.name === 'style' ? attr.value.replaceAll(/\s+/g, '') : attr.value
        return `${attr.name}=${JSON.stringify(value)}`
      })
      .sort()
    const children = Array.from(el.childNodes).map(walk).join('')
    return `<${el.tagName.toLowerCase()} ${attrs.join(' ')}>${children}</${el.tagName.toLowerCase()}>`
  }
  return Array.from(root.childNodes).map(walk).join('')
}

describe('MarkdownView math', () => {
  it('renders inline math as KaTeX', async () => {
    await renderView('a $E=mc^2$ b')
    await expect.element(view.getByTestId('math-preview').locate('.katex')).toBeInTheDocument()
  })

  it('renders a dollar math block as a display formula', async () => {
    await renderView('$$\nE=mc^2\n$$')
    await expect
      .element(view.getByTestId('code-block-math-preview').locate('.katex'))
      .toBeInTheDocument()
  })

  it('renders a math fence as a display formula', async () => {
    await renderView('```math\nE=mc^2\n```')
    await expect
      .element(view.getByTestId('code-block-math-preview').locate('.katex'))
      .toBeInTheDocument()
  })
})

describe('MarkdownView Mermaid', () => {
  const mermaidPreview = view.getByTestId('code-block-mermaid-preview')

  it('renders a Flowchart as SVG', async () => {
    await renderView('```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```')

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(mermaidPreview).toMatchTextContent('Start')
    await expect.element(mermaidPreview).toMatchTextContent('End')
  })

  it('renders a Sequence diagram as SVG', async () => {
    await renderView('```mermaid\nsequenceDiagram\n  Alice->>Bob: Hello Bob\n```')

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(mermaidPreview).toMatchTextContent('Hello Bob')
  })

  it('renders unsupported syntax as an error', async () => {
    await renderView('```mermaid\nnot a diagram\n```')

    await expect.element(mermaidPreview, { timeout: 15000 }).toHaveAttribute('data-error')
    await expect.element(mermaidPreview).toMatchTextContent('No diagram type')
  })

  it('renders passive SVG when interaction is disabled', async () => {
    await renderView('```mermaid\nflowchart LR\n  A --> B\n```', { interactive: false })

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect
      .element(mermaidPreview.locate('a, button, input, select, textarea, [tabindex], [href]'))
      .not.toBeInTheDocument()
    await expect
      .element(mermaidPreview.locate('[onclick], [onmouseover], [onerror], [onload]'))
      .not.toBeInTheDocument()
  })
})

describe('MarkdownView parity with the editor', () => {
  const editorHost = page.getByTestId('parity-editor')
  const staticHost = page.getByTestId('parity-static')
  // A rich element appears once marks are applied (editor) or on first render
  // (static); waiting on it avoids reading the DOM mid-render.
  const richSelector = `strong, em, code, del, .${TAG_MARK_CLASS}, .${LINK_TEXT_MARK_CLASS}, .${WIKILINK_VIEW_LABEL_CLASS}`

  it.each([
    '**bold** text',
    '**First**\n\n\nLast',
    '**First**\n\n#\n\n###',
    '- **First**\n-\n- Last',
    '*italic* and `code` and ~~strike~~',
    'a #tag here',
    'link [text](https://example.com) end',
    'a [[Note]] and [[target|Alias]] inline',
    '+ [ ] circle **task**',
    '- [x] square **done**',
  ])('matches the editor for %s', async (markdown) => {
    await render(
      <div data-testid="parity-editor">
        <ProseKitEditor initialMarkdown={markdown} markMode="hide" readOnly />
      </div>,
    )
    await render(
      <div data-testid="parity-static">
        <MarkdownView markdown={markdown} />
      </div>,
    )
    await expect.element(editorHost.locate(richSelector).first()).toBeInTheDocument()
    await expect.element(staticHost.locate(richSelector).first()).toBeInTheDocument()

    const editorRoot = editorHost.locate('.ProseMirror').element()
    const staticRoot = staticHost.locate('.ProseMirror').element()
    expect(canonicalize(staticRoot)).toBe(canonicalize(editorRoot))
  })

  it('matches the editor for inline math', async () => {
    const markdown = 'a $E=mc^2$ b'
    await render(
      <div data-testid="parity-editor">
        <ProseKitEditor initialMarkdown={markdown} markMode="hide" readOnly />
      </div>,
    )
    await render(
      <div data-testid="parity-static">
        <MarkdownView markdown={markdown} />
      </div>,
    )
    // KaTeX renders asynchronously in both hosts; wait for each before diffing.
    await expect.element(editorHost.locate('.katex').first()).toBeInTheDocument()
    await expect.element(staticHost.locate('.katex').first()).toBeInTheDocument()

    const editorRoot = editorHost.locate('.ProseMirror').element()
    const staticRoot = staticHost.locate('.ProseMirror').element()
    expect(canonicalize(staticRoot)).toBe(canonicalize(editorRoot))
  })

  it('matches the editor for a Mermaid diagram', async () => {
    const markdown = 'before\n\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```'
    await render(
      <div data-testid="parity-editor">
        <ProseKitEditor initialMarkdown={markdown} markMode="hide" readOnly />
      </div>,
    )
    await render(
      <div data-testid="parity-static">
        <MarkdownView markdown={markdown} />
      </div>,
    )
    const editorPreview = editorHost.getByTestId('code-block-mermaid-preview')
    const staticPreview = staticHost.getByTestId('code-block-mermaid-preview')
    await expect.element(editorPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(staticPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()

    expect(canonicalize(staticPreview.element())).toBe(canonicalize(editorPreview.element()))
  })

  async function expectBlockParity(markdown: string, selector: string) {
    await render(
      <div data-testid="parity-editor">
        <ProseKitEditor initialMarkdown={markdown} markMode="hide" readOnly />
      </div>,
    )
    await render(
      <div data-testid="parity-static">
        <MarkdownView markdown={markdown} />
      </div>,
    )
    await expect.element(editorHost.locate(selector).first()).toBeInTheDocument()
    await expect.element(staticHost.locate(selector).first()).toBeInTheDocument()

    const editorRoot = editorHost.locate('.ProseMirror').element()
    const staticRoot = staticHost.locate('.ProseMirror').element()
    expect(canonicalize(staticRoot)).toBe(canonicalize(editorRoot))
  }

  it('matches the editor for a table', async () => {
    await expectBlockParity(
      '| **a** | b | c |\n| :-- | :-: | --- |\n| 1 | *2* | |\n| 3 | 4 | 5 |',
      'td em',
    )
  })

  it('matches the editor for a nested list', async () => {
    await expectBlockParity('- One\n  - Two\n    - [ ] **Three**\n    - [x] Four\n- Five', 'strong')
  })

  it('matches the editor for a collapsed list', async () => {
    await expectBlockParity('+ **One**\n  - Two\n- Three', 'strong')
  })

  it('matches the editor for a blockquote', async () => {
    await expectBlockParity('> **One**\n>\n> > Two\n>\n> - Three', 'strong')
  })

  // The editor wraps the image with a resize handle and a menu button, so
  // compare the image and its hidden source.
  it('matches the editor for an image', async () => {
    const markdown = 'before ![photo](photo.svg) after'
    const resolveImageUrl = () => PHOTO_URL
    await render(
      <div data-testid="parity-editor">
        <ProseKitEditor
          initialMarkdown={markdown}
          resolveImageUrl={resolveImageUrl}
          markMode="hide"
          readOnly
        />
      </div>,
    )
    await render(
      <div data-testid="parity-static">
        <MarkdownView markdown={markdown} resolveImageUrl={resolveImageUrl} />
      </div>,
    )
    for (const host of [editorHost, staticHost]) {
      const image = host.getByTestId('image-preview').locate('img')
      await expect.element(image).toHaveAttribute('src', PHOTO_URL)
      await expect.element(image).toHaveAttribute('alt', 'photo')
      await expect.element(host.locate('p')).toHaveTextContent(markdown)
      await vi.waitFor(() => {
        const { width, height } = image.element().getBoundingClientRect()
        expect({ width, height }).toEqual({ width: 100, height: 100 })
      })
    }
  })

  // The stroke attributes of the icon are on its `path` elements in the editor,
  // and on the `svg` element in the view, so compare the pill without its icon.
  it('matches the editor for a file pill', async () => {
    const markdown = 'before [report.pdf](assets/report.pdf) after'
    const resolveFileInfo = () => ({ size: 1_400_000 })
    await render(
      <div data-testid="parity-editor">
        <ProseKitEditor
          initialMarkdown={markdown}
          resolveFileLink={returnTrue}
          resolveFileInfo={resolveFileInfo}
          markMode="hide"
          readOnly
        />
      </div>,
    )
    await render(
      <div data-testid="parity-static">
        <MarkdownView
          markdown={markdown}
          resolveFileLink={returnTrue}
          resolveFileInfo={resolveFileInfo}
        />
      </div>,
    )
    const [editorHtml, staticHtml] = await Promise.all(
      [editorHost, staticHost].map(async (host) => {
        await expect.element(host.getByTestId('file-pill-size')).toHaveTextContent('1.4 MB')
        await expect.element(host.getByTestId('file-pill').locate('svg')).toBeVisible()
        const root = host.locate('.ProseMirror').element().cloneNode(true) as Element
        for (const icon of root.querySelectorAll('svg')) icon.remove()
        return canonicalize(root)
      }),
    )
    expect(staticHtml).toBe(editorHtml)
  })
})
