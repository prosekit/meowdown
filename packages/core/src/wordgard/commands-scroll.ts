import { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

import { getHiddenRunAfter, getHiddenRunBefore } from './caret-hidden.ts'
import { findAtomRect } from './caret-rect.ts'

function getCaretRect(view: Wordgard, head: number) {
  const preview = findAtomRect(view, head)
  if (preview) return preview
  const before = getHiddenRunBefore(view.state, head)
  const after = getHiddenRunAfter(view.state, head)
  if (before || after) return view.coordsAtPos(before?.from ?? after?.to ?? head, before ? -1 : 1)
}

export const scrollHiddenCaret = Wordgard.scrollHandler.of((view, { from, to, spec }) => {
  const { selection } = view.state
  if (
    from !== to ||
    from !== selection.head ||
    !(selection instanceof GardSelection.Text) ||
    view.coordsAtPos(from, selection.headSide).height
  )
    return false
  const rect = getCaretRect(view, from)
  if (!rect?.height) return false
  const root = view.scrollDOM
  const bounds = root.getBoundingClientRect()
  const marker = root.ownerDocument.createElement('span')
  Object.assign(marker.style, {
    position: 'absolute',
    pointerEvents: 'none',
    visibility: 'hidden',
    top: rect.top - bounds.top + root.scrollTop - root.clientTop + 'px',
    left: rect.left - bounds.left + root.scrollLeft - root.clientLeft + 'px',
    width: '1px',
    height: rect.height + 'px',
    scrollMargin: spec.yMargin + 'px ' + spec.xMargin + 'px',
  })
  root.append(marker)
  try {
    marker.scrollIntoView({ block: spec.y, inline: spec.x, behavior: 'instant' })
  } finally {
    marker.remove()
  }
  return true
})
