import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

const isChromium = typeof navigator !== 'undefined' && /Chrom(?:e|ium)\//.test(navigator.userAgent)

function refreshDOMSelection(view: Wordgard): void {
  if (view.composing || !view.hasFocus) return
  const selection = view.contentDOM.ownerDocument.getSelection()
  if (!selection) return
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection
  if (!anchorNode || !focusNode || !view.contentDOM.contains(focusNode)) return
  selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)
}

const refreshPlugin = /* @__PURE__ */ Wordgard.Plugin.define(() => ({
  docUpdate: refreshDOMSelection,
}))

/**
 * Set the DOM selection again after every DOM update.
 *
 * Chromium caches the place where it inserts typed text. When the nodes around
 * the caret change, `getSelection()` reports the new place, but the cache keeps
 * the old one until a script sets the selection. Wordgard does not set a
 * selection that already has the right place.
 */
// TODO: Remove when Chromium updates its cached selection.
export function defineDOMSelectionRefresh(): GardState.Extension {
  return isChromium ? refreshPlugin.extension : []
}
