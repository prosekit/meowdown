import type { Command } from 'wordgard/command'
import { Node } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'
import { GardSelection, Transaction, type GardState } from 'wordgard/state'

import { defineKeymap } from '../editor.ts'
import { textToInlineLeaves } from '../schema/index.ts'
import { cleanTextFromSlice } from '../utils/clean-text.ts'

const WIKILINK_OPEN = '[['

export const wikilinkTriggerAnnotation = Transaction.Annotation.define<boolean>()

interface OpenWikilinkMenuOptions {
  allowEmpty: boolean
}

function openWikilinkMenu({ allowEmpty }: OpenWikilinkMenuOptions): Command {
  return (wg: Wordgard) => {
    const { state } = wg
    const { selection } = state
    if (!(selection instanceof GardSelection.Text)) {
      return false
    }
    if (!allowEmpty && selection.empty) {
      return false
    }
    const $from = state.doc.resolve(selection.from)
    const $to = state.doc.resolve(selection.to)
    if ($from.parent.start !== $to.parent.start) {
      return false
    }
    if ($from.parent.type.hasRole(Node.Role.Code)) {
      return false
    }

    let query = cleanTextFromSlice(selection.toSlice(state.doc))
    if (query.startsWith(WIKILINK_OPEN)) {
      return false
    }
    if (query.startsWith('[')) {
      query = query.slice(1)
    }
    const text = WIKILINK_OPEN + query

    wg.dispatch({
      changes: { from: selection.from, to: selection.to, insert: textToInlineLeaves(text) },
      selection: GardSelection.cursor(selection.from + text.length),
      annotations: wikilinkTriggerAnnotation.of(true),
      userEvent: 'input',
      scrollIntoView: true,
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
  return defineKeymap({
    'Mod-Shift-k': (wg) => {
      return (!enabled || enabled(wg.state)) && openWikilinkMenu({ allowEmpty: true })(wg, null)
    },
    '[': (wg) => {
      return (!enabled || enabled(wg.state)) && openWikilinkMenu({ allowEmpty: false })(wg, null)
    },
  })
}
