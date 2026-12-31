import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { FILE_VIEW_PREVIEW_CLASS } from '../class-names.ts'
import type { MdFileAttrs } from '../schema/index.ts'
import { getAtomViewSourcePos } from '../utils/atom-view.ts'
import { isModEvent } from '../utils/is-mod-event.ts'

import { getMarkRangeAt } from './mark-range.ts'

interface FileHit {
  from: number
  to: number
  href: string
  name: string
}

export function findFileAt(state: GardState, pos: number): FileHit | undefined {
  const range = getMarkRangeAt(state, pos, 'mdFile')
  if (!range) return
  const { href, name } = range.mark.value as MdFileAttrs
  return { from: range.from, to: range.to, href, name }
}

export interface FileClickPayload {
  href: string
  name: string
  event: MouseEvent | KeyboardEvent
  mod: boolean
}

export type FileClickHandler = (payload: FileClickPayload) => void

export function defineFileClickHandler(
  getOnClick?: (state: GardState) => FileClickHandler | undefined,
): GardState.Extension {
  return Wordgard.domEventHandler('click', (event, wg) => {
    const handler = getOnClick?.(wg.state)
    if (!handler) return false
    const target = event.target as HTMLElement | null
    const preview = target?.closest?.(`.${FILE_VIEW_PREVIEW_CLASS}`)
    if (!preview || !wg.dom.contains(preview)) return false
    const pos = getAtomViewSourcePos(wg, preview)
    if (pos == null) return false
    const hit = findFileAt(wg.state, pos)
    if (!hit) return false
    handler({ href: hit.href, name: hit.name, event, mod: isModEvent(event) })
    return true
  })
}
