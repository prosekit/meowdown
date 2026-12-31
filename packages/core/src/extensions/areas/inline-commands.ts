import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { getEditorConfig } from '../editor-config.ts'
import { defineFollowLinkHandler } from '../follow-link.ts'
import {
  defineInlineToggleKeymap,
  toggleCode,
  toggleDel,
  toggleEm,
  toggleHighlight,
  toggleStrong,
} from '../inline-toggle-commands.ts'
import { defineLinkClickHandler } from '../link-click.ts'
import { insertLink, removeLink, updateLink } from '../link-commands.ts'
import { defineLinkPaste } from '../link-paste.ts'
import { defineTagClickHandler } from '../tag-click.ts'

/**
 * The commands of this area, by name.
 */
export const inlineCommandsCommands = {
  toggleEm,
  toggleStrong,
  toggleCode,
  toggleDel,
  toggleHighlight,
  insertLink,
  updateLink,
  removeLink,
} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineInlineCommandsArea(): GardState.Extension {
  return [
    defineInlineToggleKeymap(),
    defineTagClickHandler((state) => getEditorConfig(state).onTagClick),
    defineLinkClickHandler((state) => getEditorConfig(state).onLinkClick),
    defineFollowLinkHandler(getEditorConfig),
    defineLinkPaste((state) => !!getEditorConfig(state).linkPaste),
  ]
}
