import type { Node } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { isNodeOfType } from './node-names.ts'
import { Paragraph } from './schema.ts'

// A plain textblock already takes the caret from a click below it.
function acceptsCaretAtEnd(node: Node): boolean {
  return node.isPlot && node.isTextblock && !isNodeOfType(node, 'codeBlock')
}

function handleMouseDown(event: MouseEvent, wg: Wordgard): boolean {
  // A press on any block targets that block's DOM. Only a press on the
  // editor's own box (its padding, the gaps between blocks, the space below
  // them) targets the editor element.
  if (event.target !== wg.contentDOM) return false
  if (event.button !== 0 || !wg.state.facet(Wordgard.editable) || wg.state.readOnly) return false

  const { doc } = wg.state
  const lastBlock = doc.content.at(-1)
  if (!lastBlock || acceptsCaretAtEnd(lastBlock)) return false

  // An empty bottom line, such as a fresh bullet, already takes the native caret.
  let bottom: Node | undefined = lastBlock
  while (bottom?.isPlot && !bottom.isTextblock && !isNodeOfType(bottom, 'table')) {
    bottom = bottom.content.at(-1)
  }
  if (bottom?.isPlot && bottom.contentLength === 0 && acceptsCaretAtEnd(bottom)) return false

  const end = doc.contentLength
  const lastBlockDOM = wg.nodeDOM(end - lastBlock.length)
  if (!(lastBlockDOM instanceof HTMLElement)) return false
  if (event.clientY <= lastBlockDOM.getBoundingClientRect().bottom) return false

  wg.dispatch({
    changes: { from: end, insert: [Paragraph.create()] },
    selection: GardSelection.cursor(end + 1),
    scrollIntoView: true,
    userEvent: 'input',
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
