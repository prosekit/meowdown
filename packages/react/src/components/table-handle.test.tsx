import '../testing/index.ts'

import dedent from 'dedent'
import { createRef, type Ref } from 'react'
import { describe, expect, it } from 'vitest'
import { mouse } from 'vitest-browser-commands/playwright'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { hover, unhover } from '../testing/mouse.ts'

import { MarkdownEditor } from './wordgard-editor.tsx'
import type { EditorHandle } from './wordgard-editor.tsx'

const root = page.locate('wg-content')
const columnHandle = page.getByTestId('table-handle-column')
const rowHandle = page.getByTestId('table-handle-row')
const columnMenu = page.getByTestId('table-handle-column-menu')
const rowMenu = page.getByTestId('table-handle-row-menu')

const TABLE_MARKDOWN = dedent`
  | a | b |
  | --- | --- |
  | 1 | 2 |
`

// The mouse position persists across tests; park it first so a leftover
// position over the new editor cannot open a handle.
async function renderEditor(ref?: Ref<EditorHandle>) {
  await unhover()
  return await render(<MarkdownEditor handleRef={ref} initialMarkdown={TABLE_MARKDOWN} />)
}

// The first body cell ("1") sits in column 0, row 1. Hovering it reveals both
// the column handle (above column 0) and the row handle (left of that row).
function firstBodyCell() {
  return root.locate('td').first()
}

describe('TableHandle', () => {
  it('shows the column and row handles when hovering a cell', async () => {
    await renderEditor()
    await expect.element(columnHandle).not.toBeInTheDocument()
    await expect.element(rowHandle).not.toBeInTheDocument()
    await hover(firstBodyCell())
    await expect.element(columnHandle).toBeVisible()
    await expect.element(rowHandle).toBeVisible()
  })

  it('inserts a column to the right', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    await columnHandle.click()
    await columnMenu.getByTestId('table-insert-right').click()
    expect(ref.current?.getMarkdown()).toBe('| a |  | b |\n| --- | --- | --- |\n| 1 |  | 2 |\n')
  })

  it('mounts the menu items only while the menu is open', async () => {
    await renderEditor()
    await hover(firstBodyCell())
    await expect.element(columnMenu.getByTestId('table-insert-left')).not.toBeInTheDocument()
    await columnHandle.click()
    await expect.element(columnMenu.getByTestId('table-insert-left')).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(columnMenu.getByTestId('table-insert-left')).not.toBeInTheDocument()
  })

  it('selects a menu item with the keyboard', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    await columnHandle.click()
    await expect
      .element(columnMenu.getByTestId('table-insert-left'))
      .toHaveAttribute('data-highlighted')
    await userEvent.keyboard('{ArrowDown}')
    await expect
      .element(columnMenu.getByTestId('table-insert-right'))
      .toHaveAttribute('data-highlighted')
    await userEvent.keyboard('{Enter}')
    expect(ref.current?.getMarkdown()).toBe('| a |  | b |\n| --- | --- | --- |\n| 1 |  | 2 |\n')
  })

  it('deletes a column', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    await columnHandle.click()
    await columnMenu.getByTestId('table-delete-column').click()
    expect(ref.current?.getMarkdown()).toBe('| b |\n| --- |\n| 2 |\n')
  })

  it('inserts a row below', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    await rowHandle.click()
    await rowMenu.getByTestId('table-insert-below').click()
    expect(ref.current?.getMarkdown()).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |\n|  |  |\n')
  })

  it('deletes a row', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    await rowHandle.click()
    await rowMenu.getByTestId('table-delete-row').click()
    expect(ref.current?.getMarkdown()).toBe('| a | b |\n| --- | --- |\n')
  })

  it('deletes the whole table', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    await columnHandle.click()
    await columnMenu.getByTestId('table-delete-table-column').click()
    expect(ref.current?.getMarkdown().includes('|')).toBe(false)
  })

  it('aligns a column to the center', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    await columnHandle.click()
    await columnMenu.getByTestId('table-align-center').click()
    expect(ref.current?.getMarkdown()).toBe('| a | b |\n| :-: | --- |\n| 1 | 2 |\n')
    await expect.element(root.locate('th[data-align="center"]')).toBeVisible()
    await expect.element(root.locate('td[data-align="center"]')).toBeVisible()
  })

  it('marks the active alignment and clears it on a second click', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    await columnHandle.click()
    await columnMenu.getByTestId('table-align-right').click()
    expect(ref.current?.getMarkdown()).toBe('| a | b |\n| --: | --- |\n| 1 | 2 |\n')

    await hover(firstBodyCell())
    await columnHandle.click()
    await expect.element(columnMenu.getByTestId('table-align-right')).toHaveAttribute('data-active')
    await columnMenu.getByTestId('table-align-right').click()
    expect(ref.current?.getMarkdown()).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |\n')
  })

  it('keeps the column alignment in an inserted row', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    await columnHandle.click()
    await columnMenu.getByTestId('table-align-center').click()

    await hover(firstBodyCell())
    await rowHandle.click()
    await rowMenu.getByTestId('table-insert-below').click()
    expect(ref.current?.getMarkdown()).toBe('| a | b |\n| :-: | --- |\n| 1 | 2 |\n|  |  |\n')
    await expect.element(root.locate('tr').last().locate('td[data-align="center"]')).toBeVisible()
  })

  it('clears the selected column without deleting it', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    await columnHandle.click()
    await columnMenu.getByTestId('table-clear-column').click()
    expect(ref.current?.getMarkdown()).toBe('|  | b |\n| --- | --- |\n|  | 2 |\n')
  })

  it('moves a column by dragging its handle past the last cell', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor(ref)
    await hover(firstBodyCell())
    const start = await hover(columnHandle)
    await mouse.down()
    await mouse.move(start.x + 8, start.y + 5)
    const target = root.locate('td').last()
    const rect = target.element().getBoundingClientRect()
    const point = await hover(target, { position: { x: rect.width - 4, y: rect.height / 2 } })
    await mouse.move(point.x + 1, point.y)
    await expect.element(page.getByTestId('table-drop-indicator')).toBeVisible()
    await mouse.up()
    expect(ref.current?.getMarkdown()).toBe('| b | a |\n| --- | --- |\n| 2 | 1 |\n')
  })
})
