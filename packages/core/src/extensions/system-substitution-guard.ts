import { Wordgard } from 'wordgard/editor'
import { GardState } from 'wordgard/state'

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
  return GardState.prec.highest(
    Wordgard.domEventHandler('beforeinput', (event, view) => {
      if (event.inputType !== 'insertReplacementText') return false

      const replacement = event.dataTransfer?.getData('text/plain') || event.data || ''
      if (!replacement.includes(EM_DASH)) return false

      event.preventDefault()

      // Restore the selection after the cancelation. See WebKit bug: https://bugs.webkit.org/show_bug.cgi?id=321420
      const { doc, selection } = view.state
      requestAnimationFrame(() => {
        const { state } = view
        if (!view.dom.isConnected || state.doc !== doc || state.selection.eq(selection)) return
        view.dispatch({ selection })
      })

      return true
    }),
  )
}
