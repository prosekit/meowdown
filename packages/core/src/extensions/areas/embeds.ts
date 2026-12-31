import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { getEditorConfig } from '../editor-config.ts'
import { defineEmbedPaste } from '../embed-paste.ts'
import { defineImageClickHandler } from '../image-click.ts'
import { defineImage } from '../image.ts'
import { defineXPostMediaClickHandler } from '../x-post-media-click.ts'
import { defineYouTubeVideoClickHandler } from '../youtube-video-click.ts'

/**
 * The commands of this area, by name.
 */
export const embedsCommands = {} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineEmbedsArea(): GardState.Extension {
  return [
    defineImage(getEditorConfig),
    defineImageClickHandler((state) => getEditorConfig(state).onImageClick),
    defineXPostMediaClickHandler((state) => getEditorConfig(state).onXPostMediaClick),
    defineYouTubeVideoClickHandler((state) => getEditorConfig(state).onYouTubeVideoClick),
    defineEmbedPaste((state) => !!getEditorConfig(state).embedPaste),
  ]
}
