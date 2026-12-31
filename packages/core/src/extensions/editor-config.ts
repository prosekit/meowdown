import { Transaction, type GardState } from 'wordgard/state'

import type { MeowdownEditor } from '../editor.ts'

import { editorConfigField, updateEditorConfigEffect } from './editor-config-getter.ts'
import type { EditorConfig } from './editor-config-types.ts'

const REACTIVE_KEYS: ReadonlySet<keyof EditorConfig> = new Set([
  'markMode',
  'readOnly',
  'spellCheck',
  'writingSuggestions',
  'autoCorrect',
  'autoCapitalize',
  'enterKeyHint',
  'dir',
  'lang',
  'ariaLabel',
  'editorClassName',
  'placeholder',
  'singleParagraph',
  'referenceDefinitions',
  'resolveFileLink',
  'resolveWikiEmbed',
  'resolveWikilink',
])

export function defineEditorConfig(initial: EditorConfig = {}): GardState.Extension {
  return editorConfigField.init(() => ({ current: { ...initial } }))
}

export function updateEditorConfig(
  editor: Pick<MeowdownEditor, 'state' | 'dispatch'>,
  patch: Partial<EditorConfig>,
): void {
  const box = editor.state.field(editorConfigField, false)
  if (!box) return

  const prev = box.current
  let anyChanged = false
  let needsDispatch = false

  for (const key of Object.keys(patch) as Array<keyof EditorConfig>) {
    if (!Object.is(prev[key], patch[key])) {
      anyChanged = true
      if (REACTIVE_KEYS.has(key)) {
        needsDispatch = true
      }
    }
  }

  if (!anyChanged) return

  const next: EditorConfig = { ...prev, ...patch }
  box.current = next

  if (needsDispatch) {
    editor.dispatch({
      effects: updateEditorConfigEffect.of(next),
      annotations: Transaction.addToHistory.of(false),
    })
  }
}
