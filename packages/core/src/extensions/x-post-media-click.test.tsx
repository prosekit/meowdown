import { X_POST_MEDIA_CLICK, type XPostMediaClickDetail } from '@meowdown/embed/x'
import { describe, expect, it, vi } from 'vitest'

import { setupFixture } from '../testing/index.ts'

import { updateEditorConfig } from './editor-config.ts'
import type { XPostMediaClickHandler } from './x-post-media-click.ts'

function createMediaClickDetail(element: HTMLElement): XPostMediaClickDetail {
  const media = {
    type: 'photo' as const,
    url: 'https://pbs.twimg.com/media/example.jpg',
    width: 800,
    height: 600,
    alt: 'Example photo',
  }
  return {
    media,
    items: [media],
    index: 0,
    element,
  }
}

function dispatchMediaClickEvent(target: HTMLElement, detail: XPostMediaClickDetail): boolean {
  return target.dispatchEvent(
    new CustomEvent(X_POST_MEDIA_CLICK, {
      detail,
      bubbles: true,
      cancelable: true,
      composed: true,
    }),
  )
}

describe('defineXPostMediaClickHandler', () => {
  it('invokes onXPostMediaClick when meowdown-embed-media-click bubbles inside the editor', () => {
    const onXPostMediaClick = vi.fn<XPostMediaClickHandler>()
    using fixture = setupFixture({ extensionOptions: { onXPostMediaClick } })
    const { dom, n } = fixture
    fixture.set(n.doc(n.paragraph('post')))

    const target = dom.firstElementChild as HTMLElement
    const detail = createMediaClickDetail(target)
    const notCanceled = dispatchMediaClickEvent(target, detail)

    expect(notCanceled).toBe(true)
    expect(onXPostMediaClick).toHaveBeenCalledTimes(1)
    expect(onXPostMediaClick.mock.calls[0]?.[0].detail).toEqual(detail)
  })

  it('propagates preventDefault from onXPostMediaClick', () => {
    const onXPostMediaClick = vi.fn((event: CustomEvent<XPostMediaClickDetail>) => {
      event.preventDefault()
    })
    using fixture = setupFixture({ extensionOptions: { onXPostMediaClick } })
    const { dom, n } = fixture
    fixture.set(n.doc(n.paragraph('post')))

    const target = dom.firstElementChild as HTMLElement
    const notCanceled = dispatchMediaClickEvent(target, createMediaClickDetail(target))

    expect(notCanceled).toBe(false)
    expect(onXPostMediaClick).toHaveBeenCalledTimes(1)
  })

  it('uses the latest handler after updateEditorConfig', () => {
    const firstHandler = vi.fn()
    const secondHandler = vi.fn()
    using fixture = setupFixture({ extensionOptions: { onXPostMediaClick: firstHandler } })
    const { editor, dom, n } = fixture
    fixture.set(n.doc(n.paragraph('post')))

    updateEditorConfig(editor, { onXPostMediaClick: secondHandler })
    const target = dom.firstElementChild as HTMLElement
    dispatchMediaClickEvent(target, createMediaClickDetail(target))

    expect(firstHandler).not.toHaveBeenCalled()
    expect(secondHandler).toHaveBeenCalledTimes(1)
  })
})
