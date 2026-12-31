import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { defineClickBelow } from '../click-below.ts'
import { getEditorConfig } from '../editor-config.ts'
import { defineEscapeCollapse } from '../escape-collapse.ts'
import { defineExitBoundaryHandler } from '../exit-boundary.ts'
import { defineSelectionDirection } from '../navigation-selection-direction.ts'
import { defineThemeReset } from '../navigation-theme.ts'
import { defineScrollToSelection } from '../scroll-to-selection.ts'
import { defineSelectDocBoundary } from '../select-doc-boundary.ts'
import { defineVirtualSelection } from '../virtual-selection.ts'

/**
 * The commands of this area, by name.
 */
export const navigationCommands = {} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineNavigationArea(): GardState.Extension {
  return [
    defineThemeReset(),
    defineSelectionDirection(),
    defineExitBoundaryHandler((state) => getEditorConfig(state).onExitBoundary),
    defineClickBelow(),
    defineEscapeCollapse(),
    defineSelectDocBoundary(),
    defineScrollToSelection(),
    defineVirtualSelection(),
  ]
}
