import '../style.css'

import { createEditor, defineDocChangeHandler, union } from '@prosekit/core'
import type { ProseMirrorNode } from '@prosekit/pm/model'
import { TextSelection } from '@prosekit/pm/state'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { defineEditorExtension } from '../extensions/extension.ts'
import { defineVirtualCaret } from '../extensions/virtual-caret.ts'

export const ENGINE = 'prosemirror'

export type PerfDoc = ProseMirrorNode

export function serialize(doc: PerfDoc): string {
  return docToMarkdown(doc)
}

function findPositionAfter(doc: PerfDoc, marker: string): number {
  let found: number | undefined
  doc.descendants((node, position) => {
    if (found != null) return false
    const index = node.isText ? (node.text ?? '').indexOf(marker) : -1
    if (index >= 0) found = position + index + marker.length
    return true
  })
  if (found == null) throw new Error(`marker not found: ${marker}`)
  return found
}

export function createPerfEditor() {
  let docChangeHandler: VoidFunction | undefined
  const editor = createEditor({
    extension: union(
      defineEditorExtension(),
      defineDocChangeHandler(() => docChangeHandler?.()),
    ),
  })
  const container = document.createElement('div')
  const caretLayer = document.createElement('div')

  return {
    parse(markdown: string): PerfDoc {
      return markdownToDoc(markdown, { nodes: editor.nodes })
    },
    setDoc(doc: PerfDoc): void {
      editor.setContent(doc)
    },
    mount(): void {
      document.body.append(caretLayer, container)
      editor.mount(container)
      editor.use(defineVirtualCaret(caretLayer))
    },
    destroy(): void {
      editor.unmount()
      caretLayer.remove()
      container.remove()
    },
    get contentElement(): HTMLElement {
      return editor.view.dom
    },
    getDoc(): PerfDoc {
      return editor.state.doc
    },
    getText(): string {
      const { doc } = editor.state
      return doc.textBetween(0, doc.content.size)
    },
    getTopLevelNodeCount(): number {
      return editor.state.doc.childCount
    },
    setCaretAfter(marker: string): void {
      const { state, view } = editor
      const position = findPositionAfter(state.doc, marker)
      view.focus()
      view.dispatch(
        state.tr.setSelection(TextSelection.create(state.doc, position)).scrollIntoView(),
      )
    },
    setDocChangeHandler(handler: VoidFunction | undefined): void {
      docChangeHandler = handler
    },
    /**
     * ProseMirror updates the DOM synchronously with the state.
     */
    flush(): void {},
  }
}

export type PerfEditor = ReturnType<typeof createPerfEditor>
