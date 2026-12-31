interface FileTarget {
  contentDOM: HTMLElement
  coordsAtPos: (pos: number) => DOMRect
}

export function pasteFiles(view: FileTarget, files: File[]): void {
  const clipboardData = new DataTransfer()
  for (const file of files) {
    clipboardData.items.add(file)
  }
  const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
  if (event.clipboardData?.files.length !== files.length) {
    Object.defineProperty(event, 'clipboardData', { value: clipboardData })
  }
  view.contentDOM.dispatchEvent(event)
}

/**
 * Mirror of `pasteFiles` for the drop path: a synthetic `drop` event carrying
 * the files, aimed at the document position `pos`. Returns the event so tests
 * can assert whether the editor consumed it (`defaultPrevented`).
 */
export function dropFiles(view: FileTarget, files: File[], pos: number): DragEvent {
  const dataTransfer = new DataTransfer()
  for (const file of files) {
    dataTransfer.items.add(file)
  }
  const coords = view.coordsAtPos(pos)
  const event = new DragEvent('drop', {
    dataTransfer,
    clientX: coords.left,
    clientY: (coords.top + coords.bottom) / 2,
    bubbles: true,
    cancelable: true,
  })
  view.contentDOM.dispatchEvent(event)
  return event
}
