import { expect } from 'vitest'
import { mouse } from 'vitest-browser-commands/playwright'
import { userEvent, type Locator } from 'vitest/browser'
import { Leaf } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'

import { findText, getSelectionSnapshot, type Fixture } from './caret-fixture.ts'

export function replaceText(view: Wordgard, query: string, replacement: string) {
  const from = findText(view.state.doc, query)
  view.dispatch({ changes: { from, to: from + query.length, insert: [Leaf.text(replacement)] } })
  view.flush()
}

export async function resizeTo(root: Locator, width: number) {
  await expect.element(root).not.toHaveAttribute('data-loading')
  const handle = root.locate('[data-resize-handle]')
  const box = handle.element().getBoundingClientRect()
  const x = Math.floor(box.left + box.width / 2),
    y = Math.floor(box.bottom - 2)
  const offset = width - Math.round(root.element().getBoundingClientRect().width)
  await mouse.move(x, y, { steps: 4 })
  await mouse.down()
  await mouse.move(x + offset, y, { steps: 5 })
  await mouse.up()
}
export async function traceKeyAt(
  setup: (text: string) => Fixture,
  text: string,
  key: string,
): Promise<string> {
  using fixture = setup(text)
  const before = getSelectionSnapshot(fixture.state)
  await userEvent.keyboard(`{${key}}`)
  return `${before}  ->  ${getSelectionSnapshot(fixture.state)}`
}
