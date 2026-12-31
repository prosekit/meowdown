import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'

/**
 * The commands of this area, by name.
 */
export const miscCommands = {} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineMiscArea(): GardState.Extension {
  return []
}
