import {
  findWrappable,
  toggleBlock,
  wrapBlock,
  wrapBlockRange,
  type Command,
} from 'wordgard/command'
import { history } from 'wordgard/history'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { defineKeymap, union } from '../editor.ts'
import { MeowdownBlockquote } from '../schema/index.ts'

import { defineBlockInputRule } from './block-rule.ts'

export const wrapInBlockquote: Command.Pure = (target) => wrapBlock(target, MeowdownBlockquote)
export const toggleBlockquote: Command.Pure = (target) => toggleBlock(target, MeowdownBlockquote)

const BLOCKQUOTE_INPUT_REGEX = /^>\s$/

function defineBlockquoteInputRule(): GardState.Extension {
  return defineBlockInputRule(BLOCKQUOTE_INPUT_REGEX, (state, match): Transaction.Spec | null => {
    const block = match[0].from.textblockParent
    if (!block || match[0].from.pos !== block.start) return null

    const wrappable = findWrappable(block.posBefore, block.posAfter, MeowdownBlockquote)
    if (!wrappable) return null

    const wrapChanges = wrapBlockRange(wrappable, MeowdownBlockquote)
    const deleteChange = { from: match[0].from.pos, to: match[0].to.pos }

    return {
      changes: { merge: [deleteChange, wrapChanges] },
      selection: (cx, changes) => GardSelection.near(cx, changes.mapPos(match[0].to.pos, 1)),
      annotations: history.isolate.of(true),
      scrollIntoView: true,
      userEvent: 'input',
    }
  })
}

function defineBlockquoteKeymap(): GardState.Extension {
  return defineKeymap({
    'Mod-Shift-b': (wg) => toggleBlockquote(wg, null),
  })
}

export function defineMeowdownBlockquote(): GardState.Extension {
  return union(
    GardState.schemaElement.of(MeowdownBlockquote),
    defineBlockquoteInputRule(),
    defineBlockquoteKeymap(),
  )
}
