import '../style.css'

import '../testing/locator.ts'

import type { Plot } from 'wordgard/doc'
import { GardSelection, Transaction } from 'wordgard/state'

import { mountEditor, type EditorOptions } from '../wordgard.ts'

import { getSelectionSnapshot } from './caret-fixture.ts'
import { nodes, positions } from './commands-fixture.ts'
export { nodes }
export { getSelectionSnapshot }

export interface SetupFixtureOptions {
  extensionOptions?: EditorOptions
  containerId?: string
}

export function setupFixture({ extensionOptions = {}, containerId }: SetupFixtureOptions = {}) {
  const editor = mountEditor(document.body, extensionOptions)
  const view = editor.getEditor()
  if (containerId) view.contentDOM.id = containerId
  return {
    editor,
    view,
    n: nodes,
    dom: view.contentDOM,
    get state() {
      return view.state
    },
    get doc() {
      return view.state.doc
    },
    get selectionSnapshot() {
      return getSelectionSnapshot(view.state)
    },
    set(doc: Plot.Doc) {
      let anchor: number | undefined, head: number | undefined
      doc.iterate((node, pos) => {
        if (!node.isPlot || !node.isTextblock) return
        const marks = positions.get(node)
        if (marks?.anchor != null) anchor = pos + 1 + marks.anchor
        if (marks?.head != null) head = pos + 1 + marks.head
        return false
      })
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: doc.slice(0) },
        selection:
          anchor == null
            ? (context) => GardSelection.atStart(context)
            : GardSelection.range(anchor, head ?? anchor),
        annotations: Transaction.addToHistory.of(false),
      })
      view.flush()
    },
    selectNode(index: number) {
      const doc = view.state.doc
      const pos = doc.content.slice(0, index).reduce((size, node) => size + node.length, 0)
      view.dispatch({ selection: GardSelection.node(pos, doc.content[index]) })
    },
    [Symbol.dispose]() {
      editor.destroy()
    },
  }
}

export type Fixture = ReturnType<typeof setupFixture>
