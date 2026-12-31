import type { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

function startDrag(wg: Wordgard): DataTransfer {
  const { state } = wg
  const slice = state.selection.toSlice(state.doc)
  const text = slice.textContent({ blockSeparator: '\n\n' })
  const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

  const dataTransfer = new DataTransfer()
  dataTransfer.setData('text/html', `<p data-meowdown="">${escaped}</p>`)
  dataTransfer.setData('text/plain', text)
  dataTransfer.effectAllowed = 'copyMove'

  const event = new DragEvent('dragstart', {
    dataTransfer,
    bubbles: true,
    cancelable: true,
  })
  if (!event.dataTransfer) {
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
  }
  wg.contentDOM.dispatchEvent(event)

  return dataTransfer
}

/**
 * Drag the block at `pos`, the way the block handle does.
 */
export function startBlockDrag(wg: Wordgard, pos: number): DataTransfer {
  const resolved = wg.state.doc.resolveNode(pos)
  if (!resolved) throw new Error(`[meowdown] no node at position ${pos}`)

  wg.dispatch({
    selection: GardSelection.range(pos, pos + resolved.node.length),
  })
  return startDrag(wg)
}

/**
 * Drag the text between `from` and `to`.
 */
export function startTextDrag(wg: Wordgard, from: number, to: number): DataTransfer {
  wg.dispatch({
    selection: GardSelection.range(from, to),
  })
  return startDrag(wg)
}
