import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { getEditorConfig } from '../editor-config.ts'
import { defineSoftBreak, insertSoftBreak } from '../soft-break.ts'
import { defineSubstitution } from '../substitution.ts'

/**
 * The commands of this area, by name.
 */
export const inlineTextCommands = { insertSoftBreak } satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineInlineTextArea(): GardState.Extension {
  return [defineSubstitution((state) => !!getEditorConfig(state).substitution), defineSoftBreak()]
}
