import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { defineCrossEditorDrag } from '../cross-editor-drag.ts'
import { getEditorConfig } from '../editor-config.ts'
import { defineFind, findCommands } from '../find.ts'
import { definePendingReplacement, pendingReplacementCommands } from '../pending-replacement.ts'
import { definePlaceholder } from '../placeholder.ts'
import { defineReadonly } from '../readonly.ts'
import { defineSingleParagraph } from '../single-paragraph.ts'
import { defineConfigAttributes } from '../view-attributes.ts'

/**
 * The commands of this area, by name.
 */
export const miscCommands = {
  ...findCommands,
  ...pendingReplacementCommands,
} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineMiscArea(): GardState.Extension {
  return [
    definePlaceholder({
      placeholder: (state) => {
        const { placeholder } = getEditorConfig(state)
        return (typeof placeholder === 'function' ? placeholder(state) : placeholder) ?? ''
      },
      strategy: 'doc',
    }),
    defineReadonly((state) => !!getEditorConfig(state).readOnly),
    defineConfigAttributes(),
    defineCrossEditorDrag(),
    defineSingleParagraph(),
    definePendingReplacement(),
    defineFind(),
  ]
}
