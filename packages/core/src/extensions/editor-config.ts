import { GardState, Transaction } from 'wordgard/state'

import type { EditorConfig } from './editor-config-types.ts'

const defaultConfig: Readonly<EditorConfig> = /* @__PURE__ */ Object.freeze({})

const patchEditorConfig = /* @__PURE__ */ Transaction.Effect.define<Partial<EditorConfig>>()

const configField = /* @__PURE__ */ GardState.Field.define<Readonly<EditorConfig>>({
  name: 'meowdown-editor-config',
  create: () => defaultConfig,
  update: (config, transaction) => {
    for (const effect of transaction.effects) {
      if (effect.is(patchEditorConfig)) config = { ...config, ...effect.value }
    }
    return config
  },
})

/**
 * Read the current configuration. Callback values are live, not historical state snapshots.
 */
export function getEditorConfig(state: GardState): Readonly<EditorConfig> {
  return state.field(configField, false) ?? defaultConfig
}

interface ConfigTarget {
  readonly state: GardState
  readonly dispatch: (transaction: Transaction.Spec) => void
}

export function updateEditorConfig(editor: ConfigTarget, patch: Partial<EditorConfig>): void {
  if (!editor.state.field(configField, false)) return
  const oldConfig = getEditorConfig(editor.state)
  const keys = Object.keys(patch) as (keyof EditorConfig)[]
  if (keys.every((key) => patch[key] === oldConfig[key])) return
  editor.dispatch({
    effects: patchEditorConfig.of(patch),
    annotations: Transaction.addToHistory.of(false),
  })
}

export function defineEditorConfig(initialConfig: EditorConfig): GardState.Extension {
  return configField.init(() => initialConfig)
}
