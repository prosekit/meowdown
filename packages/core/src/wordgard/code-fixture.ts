import '../testing/locator.ts'

import type { Plot } from 'wordgard/doc'

import { mountEditor } from '../wordgard.ts'

import { markdownToDoc } from './converters.ts'
import { CodeBlock } from './schema.ts'

export function setupCodeEditor(source: string | Plot.Doc = '', anchor = 0, head = anchor) {
  const doc = typeof source === 'string' ? markdownToDoc(source) : source
  let start = 1
  let found = false
  doc.iterate((node, pos) => {
    if (!found && node.type === CodeBlock.type) {
      start = pos + 1
      found = true
    }
  })
  const handle = mountEditor(document.body)
  const editor = handle.getEditor()
  editor.dispatch({
    changes: { from: 0, to: editor.state.doc.length, insert: doc.slice(0) },
    selection: { anchor: start + anchor, head: start + head },
  })
  editor.focus()
  return {
    editor,
    get doc() {
      return editor.state.doc
    },
    [Symbol.dispose]: handle.destroy,
  }
}
