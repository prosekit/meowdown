import '../testing/index.ts'

import { returnTrue } from '@ocavue/utils'
import { createRef } from 'react'
import { expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { MarkdownEditor, useKeymap, type EditorHandle } from '../index.ts'
import { resolveWikilinkAlias } from '../testing/resolve-wikilink-alias.ts'
import { createXPost } from '../testing/x-post-fixture.ts'
import { createYouTubeVideo } from '../testing/youtube-fixture.ts'

const root = page.locate('.meowdown-content')
it('updates heading and Backspace behavior without replacing the editor', async () => {
  const ref = createRef<EditorHandle>()
  const screen = await render(
    <MarkdownEditor handleRef={ref} initialMarkdown="# Title" initialSelection="end" />,
  )
  const handle = ref.current!
  await screen.rerender(<MarkdownEditor handleRef={ref} bulletAfterHeading />)
  handle.focus()
  await userEvent.keyboard('{Enter}')
  await expect.element(root.locate('[data-list-kind="bullet"]')).toBeInTheDocument()
  handle.setState('foo', 'start')
  await userEvent.keyboard('{Enter}')
  await vi.waitFor(() => expect(root.element().children).toHaveLength(2))
  await screen.rerender(
    <MarkdownEditor handleRef={ref} bulletAfterHeading backspaceDeletesEmptyFirstBlock />,
  )
  handle.setSelection('start')
  await userEvent.keyboard('{Backspace}')
  await vi.waitFor(() => expect(root.element().children).toHaveLength(1))
  expect(handle.getMarkdown()).toBe('foo\n')
})

it('uses the editing defaults for explicitly undefined options', async () => {
  const ref = createRef<EditorHandle>()
  await render(
    <MarkdownEditor
      handleRef={ref}
      linkPaste={undefined}
      embedPaste={undefined}
      substitution={undefined}
    />,
  )
  ref.current?.focus()
  await userEvent.keyboard('(c) ')
  expect(ref.current?.getMarkdown()).toBe('© \n')
})

it('finds a heading by its host-resolved wiki label', async () => {
  const ref = createRef<EditorHandle>()
  await render(
    <MarkdownEditor
      handleRef={ref}
      initialMarkdown={'before\n\n# [[note|Shown name]]'}
      resolveWikilink={resolveWikilinkAlias}
    />,
  )
  expect(ref.current?.revealHeading('#shown-name')).toBe(true)
  expect(ref.current?.getSelection().anchor).toBe(9)
})

it('keeps selection actions and pending previews hidden while read-only', async () => {
  const ref = createRef<EditorHandle>()
  const props = { handleRef: ref, initialMarkdown: 'hello', onSelectionMenuSearch: () => [] }
  const screen = await render(<MarkdownEditor {...props} />)
  const handle = ref.current!
  handle.setSelection({ type: 'text', anchor: 1, head: 6 })
  handle.openSelectionMenu()
  await expect.element(page.getByTestId('selection-menu')).toBeVisible()
  await screen.rerender(<MarkdownEditor {...props} readOnly />)
  handle.openSelectionMenu()
  handle.startPendingReplacement({ mode: 'replace', from: 1, to: 6 })
  await expect.element(page.getByTestId('selection-menu')).not.toBeInTheDocument()
  await expect.element(page.getByTestId('pending-replacement')).not.toBeInTheDocument()
})

it('uses the current click handlers on existing media cards', async () => {
  const post = createXPost()
  post.media = [
    {
      type: 'photo',
      url: "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='100'%20height='100'/%3E",
      width: 100,
      height: 100,
    },
  ]
  const props = {
    initialMarkdown:
      '![](https://x.com/jack/status/20)\n\n![](https://www.youtube.com/watch?v=aqz-KE-bpKQ)',
    resolveXPost: () => post,
    resolveYouTubeVideo: () => createYouTubeVideo(),
    mediaUrlProtocols: ['data:'],
  }
  const old = vi.fn((event: Event) => event.preventDefault())
  const latest = vi.fn((event: Event) => event.preventDefault())
  const screen = await render(
    <MarkdownEditor {...props} onXPostMediaClick={old} onYouTubeVideoClick={old} />,
  )
  const photo = root.locate('[data-media] img')
  const play = root.getByRole('button', { name: 'Play: Big Buck Bunny' })
  await expect.element(photo).toBeVisible()
  await expect.element(play).toBeVisible()
  const original = photo.element()
  await screen.rerender(
    <MarkdownEditor {...props} onXPostMediaClick={latest} onYouTubeVideoClick={latest} />,
  )
  expect(photo.element()).toBe(original)
  await photo.click()
  await play.click()
  expect(latest).toHaveBeenCalledTimes(2)
  expect(old).not.toHaveBeenCalled()
  await screen.rerender(<MarkdownEditor {...props} />)
  await play.click()
  expect(latest).toHaveBeenCalledTimes(2)
  await expect.element(root.locate('iframe')).toBeInTheDocument()
})

it('orders host shortcuts by priority', async () => {
  const low = vi.fn(returnTrue)
  const high = vi.fn(returnTrue)
  function Shortcuts() {
    useKeymap({ F2: low }, { priority: 1 })
    useKeymap({ F2: high }, { priority: 3 })
    return null
  }
  await render(
    <MarkdownEditor>
      <Shortcuts />
    </MarkdownEditor>,
  )
  await root.click()
  await userEvent.keyboard('{F2}')
  expect(high).toHaveBeenCalledOnce()
  expect(low).not.toHaveBeenCalled()
})

it('offers inline slash commands and host results in a single paragraph', async () => {
  const ref = createRef<EditorHandle>()
  await render(
    <MarkdownEditor
      handleRef={ref}
      singleParagraph
      onSlashMenuSearch={() => [{ label: 'Meeting', onSelect: vi.fn() }]}
    />,
  )
  await root.click()
  await userEvent.keyboard('/')
  const menu = page.getByTestId('slash-menu')
  await expect.element(menu.getByText('Meeting')).toBeVisible()
  await menu.getByText('Now', { exact: true }).click()
  expect(ref.current?.getMarkdown()).toMatch(/^\d+:\d\d[ap]m$/)
})

it('uses the latest frontmatter setting to parse new Markdown', async () => {
  const ref = createRef<EditorHandle>()
  const screen = await render(<MarkdownEditor handleRef={ref} />)
  await screen.rerender(<MarkdownEditor handleRef={ref} frontmatter />)
  ref.current?.setMarkdown('---\ntitle: Example\n---\n\nBody')
  await expect.element(root).toHaveTextContent('Body')
  expect(root.element().textContent).not.toContain('title: Example')
  ref.current?.setMarkdown('Body')
  await screen.rerender(<MarkdownEditor handleRef={ref} />)
  ref.current?.setMarkdown('---\ntitle: Example\n---\n\nBody')
  await expect.element(root).toMatchTextContent('title: Example')
})

it('uses state to compute a placeholder', async () => {
  await render(
    <MarkdownEditor placeholder={(state) => (state.doc.firstChild != null ? 'Type here' : '')} />,
  )
  await expect
    .element(root.locate('wg-placeholder,[data-placeholder="Type here"]'))
    .toBeInTheDocument()
  expect(
    root.element().querySelector('wg-placeholder')?.textContent ??
      root.element().querySelector('[data-placeholder]')?.getAttribute('data-placeholder'),
  ).toBe('Type here')
})

it('removes tag activation when the host clears the callback', async () => {
  const ref = createRef<EditorHandle>()
  const onTagClick = vi.fn()
  const screen = await render(
    <MarkdownEditor handleRef={ref} initialMarkdown="see #label" onTagClick={onTagClick} />,
  )
  await root.locate('.md-tag').click()
  expect(onTagClick).toHaveBeenCalledOnce()
  await screen.rerender(<MarkdownEditor handleRef={ref} />)
  await root.locate('.md-tag').click()
  expect(onTagClick).toHaveBeenCalledOnce()
})

it('reads the current clock when the user chooses Now', async () => {
  const ref = createRef<EditorHandle>()
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(new Date(2025, 0, 1, 15, 15))
    await render(<MarkdownEditor handleRef={ref} timeFormat="24" />)
    await root.click()
    await userEvent.keyboard('/')
    const now = page.getByTestId('slash-menu').getByText('Now', { exact: true })
    await expect.element(now).toBeVisible()
    vi.setSystemTime(new Date(2025, 0, 1, 15, 16))
    await now.click()
    expect(ref.current?.getMarkdown()).toBe('15:16\n')
  } finally {
    vi.useRealTimers()
  }
})
