import type { Plot } from 'wordgard/doc'

import { createEditor } from '../editor/editor.ts'
import {
  defineEditorExtension,
  type EditorCommands,
  type EditorExtensionOptions,
} from '../extensions/extension.ts'
import { getMarkBuilders } from '../extensions/inline-mark.ts'
import { getSharedSchema } from '../extensions/schema.ts'

import { getSelectionSnapshot } from './selection-snapshot.ts'
import { extractTaggedSelection } from './tagged-selection.ts'

/**
 * An editor fixture without a DOM, for tests that only need the document and the editor state.
 */
export function setupHeadlessFixture(extensionOptions?: EditorExtensionOptions) {
  const extension = defineEditorExtension(extensionOptions)
  const editor = createEditor<EditorCommands>({ extension })

  return {
    editor,
    n: editor.nodes,
    m: getMarkBuilders(),

    get schema() {
      return getSharedSchema()
    },

    get state() {
      return editor.state
    },

    get doc() {
      return editor.state.doc
    },

    get selectionSnapshot() {
      const snapshot = getSelectionSnapshot(editor.state)
      // Wrap the snapshot in newlines if it contains multiple lines, so that snapshot testing is easier to read and diff.
      return snapshot.includes('\n') ? `\n${snapshot}\n` : snapshot
    },

    /**
     * Replace the document. `<a>` and `<b>` in the text set the selection.
     */
    set(taggedDoc: Plot.Doc) {
      const { doc, selection } = extractTaggedSelection(taggedDoc)
      editor.setDoc(doc, selection)
    },
  }
}
