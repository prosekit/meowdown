import { KeyBinding } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { toWordgardCommand, type EditorCommand } from '../editor/command.ts'
import { cleanTextFromSlice } from '../utils/clean-text.ts'

import { textToLeaves } from './builders.ts'
import { sliceSelection } from './clipboard-slice.ts'
import { triggerInserted } from './commands.ts'
import { isNodeOfType } from './node-names.ts'

const WIKILINK_OPEN = '[['

interface OpenWikilinkMenuOptions {
  /**
   * Whether an empty selection may open the menu.
   */
  allowEmpty: boolean
}

/**
 * Inserts the `[[` wikilink trigger at the cursor and opens the wikilink menu.
 * Any selected visible text becomes the initial query, so selecting bold
 * "Cat naps" and running this yields `[[Cat naps` without the hidden `**`
 * markers. A leading `[` in the selection is dropped; a selection that already
 * starts with `[[`, that spans more than one block, or that sits in a code block
 * is left untouched.
 */
function openWikilinkMenu({ allowEmpty }: OpenWikilinkMenuOptions): EditorCommand {
  return (state, dispatch) => {
    const { selection, sel } = state
    if (!(selection instanceof GardSelection.Text)) {
      return false
    }
    if (!allowEmpty && selection.empty) {
      return false
    }
    if (sel.head.parent.start !== sel.anchor.parent.start) {
      return false
    }
    // The menu never opens in a code block, so a `[[` there is inert noise.
    if (isNodeOfType(sel.head.parent.node, 'codeBlock')) {
      return false
    }

    let query = selection.empty ? '' : cleanTextFromSlice(sliceSelection(state))
    if (query.startsWith(WIKILINK_OPEN)) {
      return false
    }
    if (query.startsWith('[')) {
      query = query.slice(1)
    }
    const text = WIKILINK_OPEN + query

    // The programmatic insert does not open the regex-triggered menu on its own,
    // so the same transaction asks for a scan at the new cursor to open it.
    dispatch?.({
      changes: { from: selection.from, to: selection.to, insert: textToLeaves(text) },
      selection: GardSelection.cursor(selection.from + text.length),
      annotations: triggerInserted.of(true),
      scrollIntoView: true,
      userEvent: 'input',
    })
    return true
  }
}

/**
 * Binds `Mod-Shift-k` to open the wikilink menu, and `[` to wrap a selected
 * phrase into an open wikilink (`[[phrase`) with the menu searching it.
 */
export function defineWikilinkTrigger(
  enabled?: (state: GardState) => boolean,
): GardState.Extension {
  const createCommand = (options: OpenWikilinkMenuOptions) => {
    const openMenu = openWikilinkMenu(options)
    return toWordgardCommand((state, dispatch, view) => {
      return (!enabled || enabled(state)) && openMenu(state, dispatch, view)
    })
  }
  return [
    KeyBinding.of({ key: 'Mod-Shift-k', run: createCommand({ allowEmpty: true }) }).extension,
    // The browser types the bracket when the command declines.
    KeyBinding.of({ char: '[', run: createCommand({ allowEmpty: false }), allowDefault: true })
      .extension,
  ]
}
