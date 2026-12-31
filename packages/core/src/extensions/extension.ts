import { history } from 'wordgard/history'
import { GardState } from 'wordgard/state'

import { createEditor, defineCommands, type Editor } from '../editor/editor.ts'

import { atomsCommands, defineAtomsArea } from './areas/atoms.ts'
import { blocksCommands, defineBlocksArea } from './areas/blocks.ts'
import { caretCommands, defineCaretArea } from './areas/caret.ts'
import { clipboardCommands, defineClipboardArea } from './areas/clipboard.ts'
import { codeBlocksCommands, defineCodeBlocksArea } from './areas/code-blocks.ts'
import { defineInlineCommandsArea, inlineCommandsCommands } from './areas/inline-commands.ts'
import { defineListsArea, listsCommands } from './areas/lists.ts'
import { defineTablesArea, tablesCommands } from './areas/tables.ts'
import { defineEditorConfig } from './editor-config.ts'
import type { EditorConfig } from './editor-config-types.ts'
import { frontmatterField } from './frontmatter.ts'
import { defineInlineMarkPlugin } from './inline-mark-plugin.ts'
import { defineMarkMode } from './mark-mode.ts'
import { SCHEMA_ELEMENTS } from './schema.ts'

/**
 * Initial configuration, updatable with `updateEditorConfig`.
 */
export type EditorExtensionOptions = EditorConfig

export type EditorExtension = GardState.Extension

const editorCommands = {
  ...blocksCommands,
  ...listsCommands,
  ...tablesCommands,
  ...codeBlocksCommands,
  ...inlineCommandsCommands,
  ...atomsCommands,
  ...caretCommands,
  ...clipboardCommands,
}

export type EditorCommands = typeof editorCommands

export function defineEditorExtension(options: EditorExtensionOptions = {}): EditorExtension {
  return [
    GardState.schemaElement.of(SCHEMA_ELEMENTS),
    frontmatterField,
    defineEditorConfig(options),
    defineInlineMarkPlugin(),
    defineMarkMode(),
    defineCommands(editorCommands),

    // Earlier areas take precedence for a key that several areas bind.
    defineCaretArea(),
    defineAtomsArea(),
    defineInlineCommandsArea(),
    defineCodeBlocksArea(),
    defineTablesArea(),
    defineListsArea(),
    defineClipboardArea(),
    defineBlocksArea(),

    history(),
  ]
}

export type TypedEditor = Editor<EditorCommands>

export function createMeowdownEditor(options: EditorExtensionOptions = {}): TypedEditor {
  return createEditor<EditorCommands>({ extension: defineEditorExtension(options) })
}
