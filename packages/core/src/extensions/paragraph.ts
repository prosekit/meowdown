import { setTextblockType, type Command } from 'wordgard/command'
import { GardState } from 'wordgard/state'

import { defineKeymap, union } from '../editor.ts'
import { MeowdownParagraph } from '../schema/index.ts'

export const setParagraph: Command.Pure = (target) => setTextblockType(target, MeowdownParagraph)

export function defineMeowdownParagraph(): GardState.Extension {
  return union(
    GardState.schemaElement.of(MeowdownParagraph),
    defineKeymap({
      'Mod-Alt-0': (wg) => setParagraph(wg, null),
    }),
  )
}
