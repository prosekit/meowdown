import type { GardState } from 'wordgard/state'

import type { MeowdownEditor } from '../editor.ts'

import { editorConfigField, updateEditorConfigEffect } from './editor-config-getter.ts'
import type { EditorConfig } from './editor-config-types.ts'

export function defineEditorConfig(initial: EditorConfig = {}): GardState.Extension {
  return editorConfigField.init(() => ({ ...initial }))
}

export function updateEditorConfig(
  editor: Pick<MeowdownEditor, 'dispatch'>,
  patch: Partial<EditorConfig>,
): void {
  editor.dispatch({
    effects: updateEditorConfigEffect.of(patch),
  })
}
