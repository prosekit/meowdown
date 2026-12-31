import { moveToDocSide } from 'wordgard/command'
import type { GardState } from 'wordgard/state'

import { defineKeymap } from '../editor.ts'

/**
 * Binds the document-boundary motions (`Mod-ArrowUp` / `Mod-ArrowDown`
 * move the caret to the document start / end; the Shift variants extend the
 * selection there). Bound explicitly instead of relying on the browser's
 * native handling: WebKit gives up the native move when the document starts
 * with a `contenteditable=false` element (a list marker or checkbox).
 *
 * See also https://bugs.webkit.org/show_bug.cgi?id=108987
 */
export function defineSelectDocBoundary(): GardState.Extension {
  return defineKeymap({
    'Mod-ArrowUp': (wg) => moveToDocSide(wg, { side: 'start', extend: false }),
    'Mod-ArrowDown': (wg) => moveToDocSide(wg, { side: 'end', extend: false }),
    'Mod-Shift-ArrowUp': (wg) => moveToDocSide(wg, { side: 'start', extend: true }),
    'Mod-Shift-ArrowDown': (wg) => moveToDocSide(wg, { side: 'end', extend: true }),
  })
}
