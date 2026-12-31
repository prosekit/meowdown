import { Command, enter } from 'wordgard/command'
import { GardSelection, GardState } from 'wordgard/state'

import { toWordgardCommand, type EditorCommand } from '../editor/command.ts'

import { createListTag } from './list-transform.ts'
import { Heading, Paragraph } from './schema.ts'

/**
 * Claim Enter only when the selection is an empty caret at the very end of the
 * document's first heading (the note's title line). Every other Enter (a later
 * heading, mid-heading, in a paragraph, inside a list) returns false and falls
 * through to the editor's default handling.
 */
const bulletAfterHeadingOnEnter: EditorCommand = (state, dispatch) => {
  if (state.readOnly || !state.selection.isCursor) return false
  const { parent, pos } = state.sel.head
  // Only the document's first block, and only when that block is a heading.
  if (parent.depth !== 1 || parent.index !== 0 || parent.type !== Heading) return false
  // Only at the end of the heading's text; Enter elsewhere splits as usual.
  if (pos !== parent.end) return false
  if (dispatch) {
    const bullet = createListTag({ kind: 'bullet' }).create([Paragraph.create()])
    const afterHeading = parent.after
    dispatch({
      changes: { from: afterHeading, insert: [bullet] },
      // The caret lands inside the new empty bullet: one past the list's open
      // token, one past the paragraph's, is the first text position within it.
      selection: GardSelection.cursor(afterHeading + 2),
      scrollIntoView: true,
      userEvent: 'insert',
    })
  }
  return true
}

/**
 * "Type a title, press Return, start bullets." When this extension is applied,
 * pressing Enter at the end of the document's first heading (the title line)
 * drops the caret into a fresh empty bullet instead of a plain paragraph.
 */
export function defineBulletAfterHeading(
  enabled?: (state: GardState) => boolean,
): GardState.Extension {
  const command: EditorCommand = (state, dispatch) => {
    return (!enabled || enabled(state)) && bulletAfterHeadingOnEnter(state, dispatch)
  }
  return GardState.prec.high(Command.handler(enter, toWordgardCommand(command)))
}
