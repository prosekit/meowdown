import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

const REVERT = 'revert-layer'

/**
 * Turns off the parts of Wordgard's base theme that `style.css` replaces. The
 * base theme is unlayered, so it wins over every rule in a cascade layer.
 * `revert-layer` rolls each property back to the layered value.
 */
export function defineThemeReset(): GardState.Extension {
  return Wordgard.theme({
    '&': { border: REVERT },
    '&.wg-focused': { outline: REVERT },
    // A scroll container here would clip overflowing block controls and catch
    // sticky ones. The host scrolls the editor.
    'wg-scroller': { overflowX: REVERT },
    'wg-content': {
      padding: REVERT,
      whiteSpace: REVERT,
      overflowWrap: REVERT,
      wordBreak: REVERT,
    },
    '.wg-selected-node': { outline: REVERT },
  })
}
