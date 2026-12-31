import '../style.css'

import '../testing/locator.ts'

import { expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Leaf } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

import { markdownToDoc } from './converters.ts'
import { defineInline } from './inline.ts'
import {
  defineInteractions,
  dismissLinkHover,
  getLinkUnitAt,
  type InteractionOptions,
} from './interactions.ts'
import { schema } from './schema.ts'

const root = page.locate('wg-content')
function setupInteractions(markdown: string, options: InteractionOptions, from = 1, to = from) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, defineInteractions(options), defineInline(options)],
    doc: markdownToDoc(markdown),
    selection: GardSelection.range(from, to),
  })
  editor.focus()
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

it('activates a selected wikilink on Enter without splitting the paragraph', async () => {
  const onWikilinkClick = vi.fn()
  using fixture = setupInteractions('[[first]][[second]]', { onWikilinkClick }, 1, 10)
  const { editor } = fixture
  await userEvent.keyboard('{Enter}')
  expect(onWikilinkClick).toHaveBeenCalledWith(
    expect.objectContaining({ target: 'first', mod: false }),
  )
  expect(editor.state.doc.content).toHaveLength(1)
})

it('follows a link under the caret with Mod-Enter', async () => {
  const onLinkClick = vi.fn()
  using fixture = setupInteractions('**[text](url "title")**', { onLinkClick }, 6)
  const { editor } = fixture
  expect(getLinkUnitAt(editor.state, 6)).toMatchObject({
    href: 'url',
    title: 'title',
    form: 'inline',
    label: { from: 4, to: 8 },
    dest: { from: 10, to: 21 },
  })
  await userEvent.keyboard('{ControlOrMeta>}{Enter}{/ControlOrMeta}')
  expect(onLinkClick).toHaveBeenCalledWith(expect.objectContaining({ href: 'url', mod: true }))
})

it('routes clicks to the rendered link, tag, wikilink and file', async () => {
  const onLinkClick = vi.fn()
  const onTagClick = vi.fn()
  const onWikilinkClick = vi.fn()
  const onFileClick = vi.fn()
  using fixture = setupInteractions('[link](url) #tag [[first]][[next]] [file](file.pdf)', {
    markMode: 'hide',
    onLinkClick,
    onTagClick,
    onWikilinkClick,
    onFileClick,
    resolveFileLink: ({ href }) => href.endsWith('.pdf'),
  })
  const { editor } = fixture
  await root.locate('[data-md-href]').click()
  await root.locate('[data-md-tag]').click()
  await root.locate('[data-target="next"]').click()
  await root.locate('[data-md-preview="mdFile"]').click()
  expect(onLinkClick).toHaveBeenCalledWith(expect.objectContaining({ href: 'url' }))
  expect(onTagClick).toHaveBeenCalledWith(expect.objectContaining({ tag: 'tag' }))
  expect(onWikilinkClick).toHaveBeenCalledWith(expect.objectContaining({ target: 'next' }))
  expect(onFileClick).toHaveBeenCalledWith(
    expect.objectContaining({ href: 'file.pdf', name: 'file' }),
  )
  expect(editor.state.doc.content).toHaveLength(1)
})

it('tracks and dismisses link hover and resolves adjacent wikilinks', async () => {
  const onLinkHover = vi.fn<import('./interactions.ts').LinkHoverHandler>()
  const onWikilinkHover = vi.fn()
  using fixture = setupInteractions('[link](url) [[one]][[two]]', {
    onLinkHover,
    onWikilinkHover,
    markMode: 'hide',
  })
  const { editor } = fixture
  await root.locate('[data-md-href]').hover()
  await vi.waitFor(() => {
    expect(onLinkHover.mock.lastCall?.[0]?.payload.href).toBe('url')
  })
  dismissLinkHover(editor)
  expect(onLinkHover).toHaveBeenLastCalledWith(undefined)
  await root.locate('[data-target="two"]').hover()
  await vi.waitFor(() => {
    return expect(onWikilinkHover).toHaveBeenCalledWith(expect.objectContaining({ target: 'two' }))
  })
})

it('follows a tag inside its name but leaves a boundary untouched', async () => {
  const onTagClick = vi.fn()
  using fixture = setupInteractions('#topic ', { onTagClick }, 4)
  const { editor } = fixture
  await userEvent.keyboard('{ControlOrMeta>}{Enter}{/ControlOrMeta}')
  expect(onTagClick).toHaveBeenCalledWith(expect.objectContaining({ tag: 'topic', mod: true }))
  await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
  await userEvent.keyboard('{ControlOrMeta>}{Enter}{/ControlOrMeta}')
  expect(onTagClick).toHaveBeenCalledTimes(1)
  expect(editor.state.doc.content).toHaveLength(1)
})

it('sends the image element for clicks and the source for Enter', async () => {
  const onImageClick = vi.fn<import('./interactions.ts').ImageClickHandler>()
  const src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
  const markdown = '![pic](' + src + ')'
  using fixture = setupInteractions(
    markdown,
    { onImageClick, resolveImageUrl: (url) => url },
    1,
    markdown.length + 1,
  )
  const { editor } = fixture
  await userEvent.keyboard('{Enter}')
  expect(onImageClick.mock.lastCall?.[0]).toMatchObject({ src, alt: 'pic', mod: false })
  await root.locate('img').click()
  expect(onImageClick.mock.lastCall?.[0].element).toBeInstanceOf(HTMLImageElement)
  expect(editor.state.doc.content).toHaveLength(1)
})

it('refreshes reference previews after a burst of definition edits', async () => {
  using fixture = setupInteractions('[Docs][doc]\n\n[doc]: /old', {})
  const { editor } = fixture
  const end = editor.state.doc.length - 1
  const link = root.locate('a')
  await expect.element(link).toHaveAttribute('href', '/old')
  for (const text of ['one', 'two']) {
    editor.dispatch({ changes: { from: end - 3, to: end, insert: [Leaf.text(text)] } })
  }
  expect(getLinkUnitAt(editor.state, 3)?.href).toBe('/two')
  await expect.element(link).toHaveAttribute('href', '/two')
})
