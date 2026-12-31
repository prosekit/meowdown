import type { GardState } from 'wordgard/state'

import { FILE_VIEW_PREVIEW_CLASS } from '../class-names.ts'
import { getAtomUnitAt, getAtomViewSourcePos } from '../utils/atom-view.ts'
import { isModEvent } from '../utils/is-mod-event.ts'

import type { MdFileAttrs } from './inline-marks.ts'
import { defineMarkClickHandler } from './mark-click.ts'

interface FileHit {
  from: number
  to: number
  href: string
  name: string
}

export function findFileAt(state: GardState, pos: number): FileHit | undefined {
  const unit = getAtomUnitAt(state, pos, 'mdFile')
  if (!unit) return
  const { href, name } = unit.mark.attrs as object as MdFileAttrs
  return { from: unit.from, to: unit.to, href, name }
}

/**
 * Payload for {@link FileClickHandler}.
 */
export interface FileClickPayload {
  /**
   * The resolved destination from `[name](href)` or a claimed `![[target]]`.
   */
  href: string
  /**
   * The file name shown on the pill.
   */
  name: string
  /**
   * The originating click, or the `Enter`/`Mod-Enter` key press that followed the
   * pill. Read modifier keys or position a popover from it.
   */
  event: MouseEvent | KeyboardEvent
  /**
   * Whether the platform's mod key (`Command` on Apple, `Ctrl` elsewhere) was held
   * beyond the gesture that triggered the activation.
   */
  mod: boolean
}

export type FileClickHandler = (payload: FileClickPayload) => void

/**
 * Call `onClick` when the user clicks a rendered file pill, with the file's
 * `href`, `name`, and the originating `MouseEvent`. The host decides what a
 * click does (e.g. open the file in the OS default app).
 */
export function defineFileClickHandler(
  getOnClick?: (state: GardState) => FileClickHandler | undefined,
): GardState.Extension {
  return defineMarkClickHandler<FileHit>({
    enabled: (state) => !!getOnClick?.(state),
    selector: `.${FILE_VIEW_PREVIEW_CLASS}`,
    preventDefault: false,
    findPayloadAt: findFileAt,
    findPayloadForElement: (view, element) => {
      const pos = getAtomViewSourcePos(view, element)
      return pos == null ? undefined : findFileAt(view.state, pos)
    },
    onClick: ({ href, name }, event, state) => {
      getOnClick?.(state)?.({ href, name, event, mod: isModEvent(event) })
    },
  })
}
