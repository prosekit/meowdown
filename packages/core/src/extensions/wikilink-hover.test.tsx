import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { Leaf } from 'wordgard/doc'

import { setupFixture } from '../wordgard/caret-fixture.ts'
import type { WikilinkHoverHandler } from '../wordgard/interactions.ts'
import { resolveWikilinkAlias } from '../wordgard/links-fixture.ts'

const root = page.locate('wg-content')
function applyHoverable(initialMarkdown: string, onWikilinkHover: WikilinkHoverHandler) {
  return setupFixture({
    extensionOptions: {
      initialMarkdown,
      onWikilinkHover,
      resolveWikilink: resolveWikilinkAlias,
      markMode: 'hide',
    },
  })
}

function targets(onHoverChange: ReturnType<typeof vi.fn<WikilinkHoverHandler>>) {
  return onHoverChange.mock.calls.map(([hit]) => hit?.target)
}

// Only the timers the hover handler schedules are faked. Playwright's
// pointer actions poll the page with `requestAnimationFrame`, which stays real.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('wikilink hover callback', () => {
  it('emits one enter while moving among one link label and its children', async () => {
    const onHoverChange = vi.fn<WikilinkHoverHandler>()
    using fixture = applyHoverable('see [[Note|Wide alias]] here', onHoverChange)
    void fixture
    const preview = root.getByTestId('wikilink')
    const label = document.createElement('span')
    preview.element().append(label)

    await preview.hover()
    vi.runOnlyPendingTimers()
    label.dispatchEvent(
      new MouseEvent('mouseover', {
        bubbles: true,
        relatedTarget: preview.element(),
      }),
    )

    expect(onHoverChange).toHaveBeenCalledTimes(1)
    expect(onHoverChange).toHaveBeenCalledWith(
      expect.objectContaining({ target: 'Note', element: preview.element() }),
    )
  })

  it('switches between adjacent links without a leave', async () => {
    const onHoverChange = vi.fn<WikilinkHoverHandler>()
    using fixture = applyHoverable(
      '[[Alpha|A wide alias]][[Beta|Another wide alias]]',
      onHoverChange,
    )
    void fixture
    const links = root.getByTestId('wikilink')

    await links.nth(0).hover()
    vi.runOnlyPendingTimers()
    await links.nth(1).hover()

    expect(targets(onHoverChange)).toEqual(['Alpha', 'Beta'])
  })

  it('leaves when the hovered link is deleted without pointer movement', async () => {
    const onHoverChange = vi.fn<WikilinkHoverHandler>()
    using fixture = applyHoverable('before [[Note]] after', onHoverChange)

    await root.getByTestId('wikilink').hover()
    vi.runOnlyPendingTimers()
    fixture.set(fixture.n.doc(fixture.n.paragraph('before after')))
    fixture.view.flush()
    await Promise.resolve()

    expect(targets(onHoverChange)).toEqual(['Note', undefined])
  })

  it('leaves when the hovered link is replaced', async () => {
    const onHoverChange = vi.fn<WikilinkHoverHandler>()
    using fixture = applyHoverable('[[Alpha]]', onHoverChange)

    await root.getByTestId('wikilink').hover()
    vi.runOnlyPendingTimers()
    fixture.set(fixture.n.doc(fixture.n.paragraph('[[Beta]]')))
    fixture.view.flush()
    await Promise.resolve()

    expect(targets(onHoverChange)).toEqual(['Alpha', undefined])
  })

  it('keeps the same hovered element active through an unrelated transaction', async () => {
    const onHoverChange = vi.fn<WikilinkHoverHandler>()
    using fixture = applyHoverable('before [[Note]]', onHoverChange)

    await root.getByTestId('wikilink').hover()
    vi.runOnlyPendingTimers()
    fixture.view.dispatch({ changes: { from: 1, insert: [Leaf.text('new ')] } })
    fixture.view.flush()
    await Promise.resolve()

    expect(targets(onHoverChange)).toEqual(['Note'])
  })

  it('leaves when the editor is destroyed', async () => {
    const onHoverChange = vi.fn<WikilinkHoverHandler>()
    {
      using fixture = applyHoverable('[[Note]]', onHoverChange)
      void fixture
      await root.getByTestId('wikilink').hover()
      vi.runOnlyPendingTimers()
    }

    expect(targets(onHoverChange)).toEqual(['Note', undefined])
  })
})
