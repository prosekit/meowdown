import type { Slice } from 'wordgard/doc'

export function getPastedText(event: ClipboardEvent, slice: Slice): string {
  const fromClipboard = event.clipboardData?.getData('text/plain')
  if (fromClipboard) return fromClipboard
  return slice.textContent({ blockSeparator: '\n' })
}
