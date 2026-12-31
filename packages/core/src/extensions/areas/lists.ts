import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { defineBulletAfterHeading } from '../bullet-after-heading.ts'
import { getEditorConfig } from '../editor-config.ts'
import { defineMeowdownList, listCommands } from '../list.ts'
import { defineMoveBlock } from '../move-block.ts'
import { defineTabGuard } from '../tab-guard.ts'

/**
 * The commands of this area, by name.
 */
export const listsCommands = listCommands satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineListsArea(): GardState.Extension {
  return [
    defineBulletAfterHeading((state) => !!getEditorConfig(state).bulletAfterHeading),
    defineMeowdownList(),
    defineMoveBlock(),
    defineTabGuard(),
  ]
}
