import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { Priority, withPriority } from '../editor.ts'

const EM_DASH = '\u{2014}'

/**
 * Block the macOS "smart dashes" rewrite. With the `spellcheck` attribute on,
 * WebKit rewrites already-typed `--` near the caret into an em dash and
 * delivers the rewrite as a cancelable `beforeinput` with
 * `inputType: 'insertReplacementText'`. That corrupts Markdown such as the
 * `-->` closing an image sizing comment, so cancel any replacement that
 * inserts an em dash; word-level autocorrect passes through.
 */
export function defineSystemSubstitutionGuard(): GardState.Extension {
  return withPriority(
    Wordgard.domEventHandler('beforeinput', (event, wg) => {
      if (event.inputType !== 'insertReplacementText') return false

      const replacement = event.dataTransfer?.getData('text/plain') || event.data || ''
      if (!replacement.includes(EM_DASH)) return false

      event.preventDefault()

      // Restore the selection after the cancelation. See WebKit bug: https://bugs.webkit.org/show_bug.cgi?id=321420
      const { doc, selection } = wg.state
      requestAnimationFrame(() => {
        if (!wg.connected) return
        const { state } = wg
        if (state.doc !== doc || state.selection.eq(selection)) return
        wg.dispatch({ selection })
      })

      return true
    }),
    Priority.highest,
  )
}
