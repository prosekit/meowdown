import { GardState } from 'wordgard/state'

import { createEditor, defineCommands, type Editor } from '../editor/editor.ts'

import { atomsCommands, defineAtomsArea } from './areas/atoms.ts'
import { blocksCommands, defineBlocksArea } from './areas/blocks.ts'
import { caretCommands, defineCaretArea } from './areas/caret.ts'
import { clipboardCommands, defineClipboardArea } from './areas/clipboard.ts'
import { codeBlocksCommands, defineCodeBlocksArea } from './areas/code-blocks.ts'
import { defineEmbedsArea, embedsCommands } from './areas/embeds.ts'
import { defineInlineCommandsArea, inlineCommandsCommands } from './areas/inline-commands.ts'
import { defineInlineTextArea, inlineTextCommands } from './areas/inline-text.ts'
import { defineListsArea, listsCommands } from './areas/lists.ts'
import { defineMiscArea, miscCommands } from './areas/misc.ts'
import { defineNavigationArea, navigationCommands } from './areas/navigation.ts'
import { defineTablesArea, tablesCommands } from './areas/tables.ts'
import type { EditorConfig } from './editor-config-types.ts'
import { defineEditorConfig } from './editor-config.ts'
import { frontmatterField } from './frontmatter.ts'
import { defineHistory } from './history.ts'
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
  ...navigationCommands,
  ...inlineTextCommands,
  ...embedsCommands,
  ...miscCommands,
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
    defineNavigationArea(),
    defineAtomsArea(),
    defineEmbedsArea(),
    defineInlineCommandsArea(),
    defineInlineTextArea(),
    defineCodeBlocksArea(),
    defineTablesArea(),
    defineListsArea(),
    defineClipboardArea(),
    defineBlocksArea(),
    defineMiscArea(),

    defineHistory(),
  ]
}

export type TypedEditor = Editor<EditorCommands>

export function createMeowdownEditor(options: EditorExtensionOptions = {}): TypedEditor {
  return createEditor<EditorCommands>({ extension: defineEditorExtension(options) })
}
