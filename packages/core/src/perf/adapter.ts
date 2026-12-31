import '../style.css'

import type { Plot } from 'wordgard/doc'
import { GardSelection } from 'wordgard/state'

import { markdownToDoc } from '../converters/md-to-doc.ts'
import { docToMarkdown } from '../converters/doc-to-md.ts'
import { createMeowdownEditor } from '../extensions/extension.ts'
import { defineVirtualCaret } from '../extensions/virtual-caret.ts'

export const ENGINE = 'wordgard'

export type PerfDoc = Plot.Doc

export function serialize(doc: PerfDoc): string {
  return docToMarkdown(doc)
}

function findPositionAfter(doc: PerfDoc, marker: string): number {
  let found: number | undefined
  doc.iterate((node, position) => {
    if (found != null) return false
    const index = node.isLeaf && node.isText ? (node.param as string).indexOf(marker) : -1
    if (index >= 0) found = position + index + marker.length
    return undefined
  })
  if (found == null) throw new Error(`marker not found: ${marker}`)
  return found
}

export function createPerfEditor() {
  let docChangeHandler: VoidFunction | undefined
  const editor = createMeowdownEditor()
  editor.onUpdate((_state, transactions) => {
    if (transactions.some((transaction) => transaction.docChanged)) docChangeHandler?.()
  })

  const container = document.createElement('div')
  const caretLayer = document.createElement('div')

  return {
    parse(markdown: string): PerfDoc {
      return markdownToDoc(markdown, { nodes: editor.nodes })
    },
    setDoc(doc: PerfDoc): void {
      editor.setDoc(doc)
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
      return editor.view.contentDOM
    },
    getDoc(): PerfDoc {
      return editor.state.doc
    },
    getText(): string {
      return editor.state.doc.textContent()
    },
    getTopLevelNodeCount(): number {
      return editor.state.doc.content.length
    },
    setCaretAfter(marker: string): void {
      const position = findPositionAfter(editor.state.doc, marker)
      editor.view.focus()
      editor.view.dispatch({ selection: GardSelection.cursor(position), scrollIntoView: true })
    },
    setDocChangeHandler(handler: VoidFunction | undefined): void {
      docChangeHandler = handler
    },
    /**
     * Wordgard delays the DOM update to the next frame. Run it now, so that the latency includes it.
     */
    flush(): void {
      editor.view.flush()
    },
  }
}

export type PerfEditor = ReturnType<typeof createPerfEditor>
