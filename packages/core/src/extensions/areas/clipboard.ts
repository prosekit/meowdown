import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { defineClipboard } from '../clipboard.ts'

/**
 * The commands of this area, by name.
 */
export const clipboardCommands = {} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineClipboardArea(): GardState.Extension {
  return defineClipboard()
}
