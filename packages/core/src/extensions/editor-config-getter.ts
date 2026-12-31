import { GardState, Transaction } from 'wordgard/state'

import type { EditorConfig } from './editor-config-types.ts'

export interface EditorConfigBox {
  current: EditorConfig
}

export const updateEditorConfigEffect = Transaction.Effect.define<EditorConfig>({
  name: 'meowdown-update-editor-config',
})

export const editorConfigField = GardState.Field.define<EditorConfigBox>({
  name: 'meowdown-editor-config',
  create: () => ({ current: {} }),
  update(box, tr) {
    let changed = false
    for (const effect of tr.effects) {
      if (effect.is(updateEditorConfigEffect)) {
        box.current = effect.value
        changed = true
      }
    }
    return changed ? { current: box.current } : box
  },
})

export function getEditorConfig(state: GardState): EditorConfig {
  return state.field(editorConfigField, false)?.current ?? {}
}
