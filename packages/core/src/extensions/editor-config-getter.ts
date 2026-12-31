import { GardState, Transaction } from 'wordgard/state'

import type { EditorConfig } from './editor-config-types.ts'

export const updateEditorConfigEffect = Transaction.Effect.define<Partial<EditorConfig>>({
  name: 'meowdown-update-editor-config',
})

export const editorConfigField = GardState.Field.define<EditorConfig>({
  name: 'meowdown-editor-config',
  create: () => ({}),
  update(value, tr) {
    let next = value
    for (const effect of tr.effects) {
      if (effect.is(updateEditorConfigEffect)) {
        next = { ...next, ...effect.value }
      }
    }
    return next
  },
})

export function getEditorConfig(state: GardState): EditorConfig {
  return state.field(editorConfigField, false) ?? {}
}
