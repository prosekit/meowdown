import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { getEditorConfig } from '../editor-config.ts'
import { defineFileClickHandler } from '../file-click.ts'
import { defineFilePaste } from '../file-paste.ts'
import { defineFileView } from '../file-view.ts'
import { defineMath } from '../math.ts'
import { defineWikilinkClickHandler } from '../wikilink-click.ts'
import { defineWikilinkTrigger } from '../wikilink-trigger.ts'
import { defineWikilink } from '../wikilink.ts'

/**
 * The commands of this area, by name.
 */
export const atomsCommands = {} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineAtomsArea(): GardState.Extension {
  return [
    defineFileView(getEditorConfig),
    defineFileClickHandler((state) => getEditorConfig(state).onFileClick),
    defineWikilinkClickHandler((state) => getEditorConfig(state).onWikilinkClick),
    defineFilePaste(getEditorConfig),
    defineWikilinkTrigger((state) => !!getEditorConfig(state).wikilinkEnabled),
    defineWikilink(),
    defineMath(),
  ]
}
