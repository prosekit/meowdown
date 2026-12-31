import { KeyBinding } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { toWordgardCommand, type EditorCommand } from './command.ts'

/**
 * Bind keys to commands. A key uses the Wordgard key syntax, for example
 * `Mod-b`, `Shift-Enter`, or `Alt-ArrowUp`.
 */
export function defineKeymap(bindings: Record<string, EditorCommand>): GardState.Extension {
  return Object.entries(bindings).map(([key, command]) => {
    return KeyBinding.of({ key, run: toWordgardCommand(command), allowDefault: true }).extension
  })
}
