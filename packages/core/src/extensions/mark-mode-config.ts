import type { GardState } from 'wordgard/state'

import { getEditorConfig } from './editor-config-getter.ts'
import type { MarkMode } from './mark-mode.ts'

/**
 * The active mark mode, defaulting to focus when no configuration is provided.
 */
export function getMarkMode(state: GardState): MarkMode {
  return getEditorConfig(state).markMode ?? 'focus'
}
