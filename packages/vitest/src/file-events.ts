import type { Wordgard } from 'wordgard/editor'

/**
 * Synthesize a paste of `files` into the editor, working in every browser:
 * Firefox discards the DataTransfer passed to the ClipboardEvent constructor
 * (`event.clipboardData` comes back as a different, empty DataTransfer), so
 * when the files did not survive, shadow the getter with the real object.
 */
export function pasteFiles(wg: Wordgard, files: File[]): void {
  const clipboardData = new DataTransfer()
  for (const file of files) {
    clipboardData.items.add(file)
  }
  const event = new ClipboardEvent('paste', {
    clipboardData,
    bubbles: true,
    cancelable: true,
  })
  if (event.clipboardData?.files.length !== files.length) {
    Object.defineProperty(event, 'clipboardData', { value: clipboardData })
  }
  wg.contentDOM.dispatchEvent(event)
}

/**
 * Mirror of `pasteFiles` for the drop path: a synthetic `drop` event carrying
 * the files, aimed at the document position `pos`. Returns the event so tests
 * can assert whether the editor consumed it (`defaultPrevented`).
 */
export function dropFiles(wg: Wordgard, files: File[], pos: number): DragEvent {
  const dataTransfer = new DataTransfer()
  for (const file of files) {
    dataTransfer.items.add(file)
  }
  const coords = wg.coordsAtPos(pos)
  const event = new DragEvent('drop', {
    dataTransfer,
    clientX: coords.left,
    clientY: (coords.top + coords.bottom) / 2,
    bubbles: true,
    cancelable: true,
  })
  if (event.dataTransfer?.files.length !== files.length) {
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
  }
  wg.contentDOM.dispatchEvent(event)
  return event
}
