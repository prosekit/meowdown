import { expect } from 'vitest'
import { page } from 'vitest/browser'

const otherWindow = page.getByTestId('other-window')

/**
 * A frame that takes the focus from the page, as another app does.
 */
export function OtherWindow() {
  return <iframe data-testid="other-window" title="Other window" />
}

/**
 * Moves the focus to {@link OtherWindow}. The page's `window` fires `blur` and
 * the pointer stays where it is.
 */
export function focusOtherWindow(): void {
  const frame = otherWindow.element() as HTMLIFrameElement
  frame.contentWindow!.focus()
  expect(document.activeElement).toBe(frame)
}
