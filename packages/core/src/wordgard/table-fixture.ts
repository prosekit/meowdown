import type { Plot } from 'wordgard/doc'
import { GardSelection } from 'wordgard/state'

import { mountEditor } from '../wordgard.ts'

import { BlockCell, BlockHeaderCell, Table } from './schema.ts'

export const plainTable = '| a | b |\n| --- | --- |\n| 1 | 2 |'
export const alignedTable = '| a | b |\n| :-: | --- |\n| 1 | 2 |'

function cells(doc: Plot.Doc) {
  const entries: { node: Plot; pos: number }[] = []
  doc.iterate((node, pos) => {
    if (node.isPlot && (node.type === BlockCell.type || node.type === BlockHeaderCell.type)) {
      entries.push({ node, pos })
      return false
    }
  })
  return entries
}

export function setupTable(source = plainTable, index: number | null = 2, offset = 0) {
  const handle = mountEditor(document.body, { initialMarkdown: source })
  const editor = handle.getEditor()
  if (index !== null) {
    const cell = cells(editor.state.doc)[index]
    if (!cell) throw new Error('Missing cell')
    editor.dispatch({ selection: GardSelection.cursor(cell.pos + 2 + offset) })
  }
  editor.focus()
  return {
    editor,
    get doc() {
      return editor.state.doc
    },
    get cells() {
      return cells(editor.state.doc)
    },
    get texts() {
      return cells(editor.state.doc).map(({ node }) => node.textContent())
    },
    get table() {
      return editor.state.doc.content.find((node) => node.type === Table.type)
    },
    [Symbol.dispose]: handle.destroy,
  }
}
