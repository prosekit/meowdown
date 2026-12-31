import { history } from 'wordgard/history'
import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../editor/command.ts'
import { createEditor, type Editor } from '../editor/editor.ts'

import { defineEditorConfig } from './editor-config.ts'
import type { EditorConfig } from './editor-config-types.ts'
import { frontmatterField } from './frontmatter.ts'
import { defineInlineMarkPlugin } from './inline-mark-plugin.ts'
import { defineMarkMode } from './mark-mode.ts'
import { SCHEMA_ELEMENTS } from './schema.ts'
import { GardState as State } from 'wordgard/state'

/**
 * Initial configuration, updatable with `updateEditorConfig`.
 */
export type EditorExtensionOptions = EditorConfig

export type EditorExtension = GardState.Extension

export function defineEditorExtension(options: EditorExtensionOptions = {}): EditorExtension {
  return [
    State.schemaElement.of(SCHEMA_ELEMENTS),
    frontmatterField,
    defineEditorConfig(options),
    defineInlineMarkPlugin(),
    defineMarkMode(),
    history(),
  ]
}

export type EditorCommands = Record<string, CommandCreator>

export type TypedEditor = Editor<EditorCommands>

export function createMeowdownEditor(options: EditorExtensionOptions = {}): TypedEditor {
  return createEditor<EditorCommands>({ extension: defineEditorExtension(options) })
}
