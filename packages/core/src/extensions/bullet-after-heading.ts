import type { Command } from 'wordgard/command'
import { GardSelection, type GardState } from 'wordgard/state'

import { defineKeymap, Priority, withPriority } from '../editor.ts'
import {
  DEFAULT_LIST_PARAM,
  MeowdownHeading,
  MeowdownList,
  MeowdownParagraph,
} from '../schema/index.ts'

/**
 * Claim Enter only when the selection is an empty caret at the very end of the
 * document's first heading (the note's title line).
 */
const bulletAfterHeadingOnEnter: Command.Pure = ({ state }) => {
  if (!state.selection.isCursor) {
    return false
  }
  const pos = state.sel.from
  if (pos.depth !== 1) {
    return false
  }
  const block = pos.parent
  if (block.index !== 0 || block.type !== MeowdownHeading) {
    return false
  }
  if (pos.pos !== block.end) {
    return false
  }

  const bullet = MeowdownList.of({ ...DEFAULT_LIST_PARAM, kind: 'bullet' }).create([
    MeowdownParagraph.create(),
  ])
  const afterHeading = block.after
  return {
    changes: { from: afterHeading, to: afterHeading, insert: [bullet] },
    selection: GardSelection.cursor(afterHeading + 2),
    scrollIntoView: true,
    userEvent: 'insert',
  }
}

/**
 * "Type a title, press Return, start bullets." When this extension is applied,
 * pressing Enter at the end of the document's first heading (the title line)
 * drops the caret into a fresh empty bullet instead of a plain paragraph.
 */
export function defineBulletAfterHeading(
  enabled?: (state: GardState) => boolean,
): GardState.Extension {
  return withPriority(
    defineKeymap({
      Enter: (wg) => (!enabled || enabled(wg.state)) && bulletAfterHeadingOnEnter(wg, null),
    }),
    Priority.high,
  )
}
