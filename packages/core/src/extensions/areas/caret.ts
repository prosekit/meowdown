import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { defineAtomMarkNavigation } from '../atom-mark-navigation.ts'
import { defineBlockMotion } from '../block-motion.ts'
import { defineCaretNormalization } from '../caret-normalize.ts'
import { defineCompositionStart } from '../composition-start.ts'
import { defineDOMSelectionRefresh } from '../dom-selection-refresh.ts'
import { defineHiddenRunCaret } from '../hidden-run-caret.ts'
import { defineSystemSubstitutionGuard } from '../system-substitution-guard.ts'

/**
 * The commands of this area, by name.
 */
export const caretCommands = {} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineCaretArea(): GardState.Extension {
  return [
    defineSystemSubstitutionGuard(),
    defineCaretNormalization(),
    defineHiddenRunCaret(),
    defineDOMSelectionRefresh(),
    defineAtomMarkNavigation(),
    defineBlockMotion(),
    defineCompositionStart(),
  ]
}
