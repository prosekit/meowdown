import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { Priority, withPriority } from '../editor.ts'
import { getIsComposing } from '../utils/composition.ts'
import { isModEvent } from '../utils/is-mod-event.ts'
import type { PositionRange } from '../utils/range.ts'

import { getSelectedAtomRange } from './atom-mark-navigation.ts'
import type { FileClickHandler } from './file-click.ts'
import { findFileAt } from './file-click.ts'
import { getLinkUnitAt } from './get-link-unit-at.ts'
import type { ImageClickHandler } from './image-click.ts'
import { findImageAt } from './image-click.ts'
import type { LinkClickHandler } from './link-click.ts'
import type { TagClickHandler } from './tag-click.ts'
import { findTagAt } from './tag-click.ts'
import type { WikilinkClickHandler } from './wikilink-click.ts'
import { findWikilinkAt } from './wikilink-click.ts'

export interface FollowLinkHandlers {
  onWikilinkClick?: WikilinkClickHandler | undefined
  onTagClick?: TagClickHandler | undefined
  onFileClick?: FileClickHandler | undefined
  onLinkClick?: LinkClickHandler | undefined
  onImageClick?: ImageClickHandler | undefined
}

function handleAtomMarkTrigger(
  state: GardState,
  event: KeyboardEvent,
  handlers: FollowLinkHandlers,
  mod: boolean,
  selectedAtom: PositionRange,
): boolean {
  const pos = selectedAtom.from + 1
  const { onWikilinkClick, onFileClick, onImageClick } = handlers

  const wikilink = onWikilinkClick && findWikilinkAt(state, pos)
  if (wikilink) {
    onWikilinkClick({ target: wikilink.target, event, mod })
    return true
  }

  const file = onFileClick && findFileAt(state, pos)
  if (file) {
    onFileClick({ href: file.href, name: file.name, event, mod })
    return true
  }

  const image = onImageClick && findImageAt(state, pos)
  if (image) {
    onImageClick({ src: image.src, alt: image.alt, event, mod })
    return true
  }

  return false
}

function handleTextMarkTrigger(
  state: GardState,
  event: KeyboardEvent,
  handlers: FollowLinkHandlers,
  mod: boolean,
): boolean {
  const pos = state.selection.head
  const { onTagClick, onLinkClick } = handlers

  const tag = onTagClick && findTagAt(state, pos)
  if (tag && tag.from < pos && pos < tag.to) {
    onTagClick({ tag: tag.tag, event, mod })
    return true
  }

  const link = onLinkClick && getLinkUnitAt(state, pos)
  if (link && link.unit.from < pos && pos < link.unit.to) {
    onLinkClick({ href: link.href, event, mod })
    return true
  }

  return false
}

export function defineFollowLinkHandler(
  getHandlers?: (state: GardState) => FollowLinkHandlers,
): GardState.Extension {
  return withPriority(
    Wordgard.domEventHandler('keydown', (event, wg) => {
      if (getIsComposing() || event.key !== 'Enter' || event.shiftKey) {
        return false
      }

      const { state } = wg
      const currentHandlers = getHandlers?.(state) ?? {}
      const selectedAtom = getSelectedAtomRange(state)
      const mod = isModEvent(event)

      if (!selectedAtom && !mod) {
        return false
      }

      if (selectedAtom && handleAtomMarkTrigger(state, event, currentHandlers, mod, selectedAtom)) {
        return true
      }

      if (handleTextMarkTrigger(state, event, currentHandlers, mod)) {
        return true
      }

      return false
    }),
    Priority.high,
  )
}
