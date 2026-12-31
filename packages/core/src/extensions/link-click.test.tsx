import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { setupFixture, type Fixture } from '../testing/index.ts'

import type { LinkClickHandler } from './link-click.ts'
import { defineLinkEditKeymap, type LinkEditHandler } from './link-commands.ts'
import type { MarkMode } from './mark-mode.ts'
import type { TagClickHandler } from './tag-click.ts'

const pmRoot = page.locate('.ProseMirror')
const link = pmRoot.getByRole('link')
const tag = pmRoot.getByText('#work', { exact: true })

function setupClick(markdown: string, markMode: MarkMode = 'hide') {
  const onLinkClick = vi.fn<LinkClickHandler>()
  const onTagClick = vi.fn<TagClickHandler>()
  const fixture = setupFixture({ extensionOptions: { markMode, onLinkClick, onTagClick } })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(markdown)))
  return { fixture, onLinkClick, onTagClick, [Symbol.dispose]: () => fixture[Symbol.dispose]() }
}

function setTable(fixture: Fixture, cellText: string): void {
  const { n } = fixture
  fixture.set(
    n.doc(
      n.table(
        n.tableRow(n.tableHeaderCell(n.paragraph('head'))),
        n.tableRow(n.tableCell(n.paragraph(cellText))),
      ),
    ),
  )
}

describe('onLinkClick', () => {
  it('reports the destination in hide mode', async () => {
    using setup = setupClick('see [docs](https://example.com) now', 'hide')
    await userEvent.click(link)
    expect(setup.onLinkClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ href: 'https://example.com', mod: false }),
    )
  })

  it('reports the destination in focus mode', async () => {
    using setup = setupClick('see [docs](https://example.com) now', 'focus')
    await userEvent.click(link)
    expect(setup.onLinkClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ href: 'https://example.com', mod: false }),
    )
  })

  it('reports the destination in show mode', async () => {
    using setup = setupClick('see [docs](https://example.com) now', 'show')
    await userEvent.click(link)
    expect(setup.onLinkClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ href: 'https://example.com', mod: false }),
    )
  })

  it('reports a Mod-click', async () => {
    using setup = setupClick('see [docs](https://example.com) now')
    await userEvent.click(link, { modifiers: ['ControlOrMeta'] })
    expect(setup.onLinkClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ href: 'https://example.com', mod: true }),
    )
  })

  it('reports a link in a table cell', async () => {
    using setup = setupClick('')
    setTable(setup.fixture, '[docs](https://example.com)')
    await userEvent.click(link)
    expect(setup.onLinkClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ href: 'https://example.com' }),
    )
  })

  it('stays silent for a click beside the link', async () => {
    using setup = setupClick('see [docs](https://example.com) now')
    await userEvent.click(pmRoot.getByRole('paragraph'), { position: { x: 3, y: 5 } })
    expect(setup.onLinkClick).not.toHaveBeenCalled()
  })

  it('stays silent for a drag that selects the link text', async () => {
    using setup = setupClick('see [docs](https://example.com) now')
    const { width, height } = link.element().getBoundingClientRect()
    await userEvent.dragAndDrop(link, link, {
      sourcePosition: { x: 1, y: height / 2 },
      targetPosition: { x: width - 1, y: height / 2 },
    })
    expect(setup.fixture.state.selection.empty).toBe(false)
    expect(setup.onLinkClick).not.toHaveBeenCalled()
  })

  it('reports only the first click of a double click', async () => {
    using setup = setupClick('see [docs](https://example.com) now')
    await userEvent.dblClick(link)
    expect(setup.onLinkClick).toHaveBeenCalledTimes(1)
  })
})

describe('onTagClick', () => {
  it('reports the name in hide mode', async () => {
    using setup = setupClick('a #work b', 'hide')
    await userEvent.click(tag)
    expect(setup.onTagClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ tag: 'work', mod: false }),
    )
  })

  it('reports the name in focus mode', async () => {
    using setup = setupClick('a #work b', 'focus')
    await userEvent.click(tag)
    expect(setup.onTagClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ tag: 'work', mod: false }),
    )
  })

  it('reports the name in show mode', async () => {
    using setup = setupClick('a #work b', 'show')
    await userEvent.click(tag)
    expect(setup.onTagClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ tag: 'work', mod: false }),
    )
  })

  it('reports a Mod-click', async () => {
    using setup = setupClick('a #work b')
    await userEvent.click(tag, { modifiers: ['ControlOrMeta'] })
    expect(setup.onTagClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ tag: 'work', mod: true }),
    )
  })

  it('reports a tag in a table cell', async () => {
    using setup = setupClick('')
    setTable(setup.fixture, '#work')
    await userEvent.click(tag)
    expect(setup.onTagClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ tag: 'work' }),
    )
  })

  it('stays silent for a drag that selects the tag', async () => {
    using setup = setupClick('a #work b')
    const { width, height } = tag.element().getBoundingClientRect()
    await userEvent.dragAndDrop(tag, tag, {
      sourcePosition: { x: 1, y: height / 2 },
      targetPosition: { x: width - 1, y: height / 2 },
    })
    expect(setup.fixture.state.selection.empty).toBe(false)
    expect(setup.onTagClick).not.toHaveBeenCalled()
  })
})

describe('defineLinkEditKeymap', () => {
  it('Mod-k in a link selects the whole link and reports it', async () => {
    const onLinkEdit = vi.fn<LinkEditHandler>()
    using fixture = setupFixture()
    const { editor, n } = fixture
    editor.use(defineLinkEditKeymap(onLinkEdit))
    fixture.set(n.doc(n.paragraph('see [do<a>cs](https://example.com) now')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}k{/ControlOrMeta}')
    expect(onLinkEdit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ from: 5, to: 32, text: 'docs' }),
    )
    expect(onLinkEdit.mock.calls[0][0].link?.href).toBe('https://example.com')
    expect(fixture.selectionSnapshot).toBe('see ❰[docs](https://example.com)❱ now')
  })
})
