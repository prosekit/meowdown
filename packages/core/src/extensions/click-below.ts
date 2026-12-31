import { Node } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { MeowdownParagraph, Table } from '../schema/index.ts'

// A plain textblock already takes the caret from a click below it.
function acceptsCaretAtEnd(node: Node): boolean {
  return node.isPlot && node.isTextblock && !node.type.hasRole(Node.Role.Code)
}

function handleMouseDown(event: MouseEvent, wg: Wordgard): boolean {
  if (event.target !== wg.contentDOM && event.target !== wg.dom) return false
  if (event.button !== 0 || !wg.editable) return false

  const { doc } = wg.state
  const lastBlock = doc.lastChild
  if (!lastBlock || acceptsCaretAtEnd(lastBlock)) return false

  // An empty bottom line, such as a fresh bullet, already takes the native caret.
  let bottom: Node | null = lastBlock
  while (bottom && bottom.isPlot && !bottom.isTextblock && bottom.type !== Table.type) {
    bottom = bottom.lastChild
  }
  if (bottom && bottom.isPlot && bottom.contentLength === 0 && acceptsCaretAtEnd(bottom)) {
    return false
  }

  const lastBlockDOM = wg.nodeDOM(doc.length - lastBlock.length)
  if (!(lastBlockDOM instanceof HTMLElement)) return false
  if (event.clientY <= lastBlockDOM.getBoundingClientRect().bottom) return false

  if (!wg.state.schema.canContain(doc.type, MeowdownParagraph.type)) return false

  event.preventDefault()
  const end = doc.length
  const para = MeowdownParagraph.create()
  wg.dispatch({
    changes: { from: end, to: end, insert: [para] },
    selection: GardSelection.cursor(end + 1),
    scrollIntoView: true,
    userEvent: 'insert',
  })
  wg.focus()
  return true
}

/**
 * A press below the last block appends an empty paragraph and puts the caret
 * in it, when that block would otherwise keep the caret inside itself and
 * does not end in an empty line.
 */
export function defineClickBelow(): GardState.Extension {
  return Wordgard.domEventHandler('mousedown', handleMouseDown)
}
