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
    // TODO: remove both `display` overrides when Wordgard's scroller is no longer
    // a flex container. A flex container lays out its content twice for each
    // change, and the content is the whole document.
    'wg-scroller': { overflowX: REVERT, display: REVERT },
    'wg-content': {
      // Keeps the block margins inside, as a flex item does. Wordgard places its
      // caret relative to the content, from the corner of the scroller.
      display: 'flow-root',
      padding: REVERT,
      whiteSpace: REVERT,
      overflowWrap: REVERT,
      wordBreak: REVERT,
    },
    '.wg-selected-node': { outline: REVERT },
  })
}
