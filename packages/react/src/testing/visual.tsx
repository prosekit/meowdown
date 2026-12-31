import {
  GardSelection,
  CellSelection,
  TableRow,
  BlockCell,
  BlockHeaderCell,
  type Plot,
  type GardNode,
} from '@meowdown/core/wordgard'
import type { ReactNode } from 'react'
import { expect } from 'vitest'
import { render } from 'vitest-browser-react'
import { page } from 'vitest/browser'

import type { EditorHandle } from '../components/wordgard-editor.tsx'

import { unhover } from './mouse.ts'

const FRAME_TEST_ID = 'visual-frame'

const frame = page.getByTestId(FRAME_TEST_ID)
const editorRoot = page.locate('wg-content')

// Each viewport and each color scheme appears once, so two screenshots cover
// both dimensions.
const VARIANTS = [
  { viewport: 'desktop', width: 900, height: 600, theme: 'light' },
  { viewport: 'mobile', width: 390, height: 844, theme: 'dark' },
] as const

/**
 * Renders `element` in a page-sized frame. The frame paints the page
 * background, so a screenshot of it also covers popovers portaled to `body`.
 */
export async function renderVisual(element: ReactNode) {
  document.body.style.margin = '0'
  return await render(
    <div
      data-testid={FRAME_TEST_ID}
      style={{
        boxSizing: 'border-box',
        minHeight: '100vh',
        paddingBlock: 24,
        background: 'Canvas',
        color: 'CanvasText',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      {element}
    </div>,
  )
}

/**
 * Matches the frame against one reference screenshot per variant. The color
 * scheme is set on the root element so portaled popovers follow it.
 */
export async function expectScreenshots(name: string): Promise<void> {
  const root = document.documentElement
  await unhover()
  try {
    for (const variant of VARIANTS) {
      await page.viewport(variant.width, variant.height)
      // A screenshot cannot reach below the viewport, so grow it to the content.
      const contentHeight = frame.element().scrollHeight
      if (contentHeight > variant.height) {
        await page.viewport(variant.width, contentHeight)
      }
      root.style.colorScheme = variant.theme
      await expect
        .element(frame)
        .toMatchScreenshot(`${name}/${variant.viewport}-${variant.theme}`, {
          // Playwright's default `caret: 'hide'` makes Chromium turn a node
          // selection of a list item into a text selection of its content.
          screenshotOptions: { caret: 'initial' },
        })
    }
  } finally {
    root.style.colorScheme = ''
    await page.viewport(900, 600)
  }
}

/**
 * An SVG image as a data URL, so rendering it never requests the network.
 */
export function createImageUrl(width: number, height: number, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/><circle cx="50%" cy="50%" r="${Math.min(width, height) / 4}" fill="white" fill-opacity="0.6"/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function getDoc(handle: EditorHandle): Plot.Doc {
  const editor = handle.getEditor()
  if (!editor) throw new Error('editor not mounted')
  return editor.state.doc
}

/**
 * The position before each cell, by row and column.
 */
function getCellPositions(doc: Plot.Doc): number[][] {
  const rows: number[][] = []
  doc.iterate((node, pos) => {
    if (node.type === TableRow.type) {
      rows.push([])
    } else if (node.type === BlockCell.type || node.type === BlockHeaderCell.type) {
      rows.at(-1)?.push(pos)
      return false
    }
    return true
  })
  return rows
}

function getTextPosition(doc: Plot.Doc, query: string): number {
  let found = -1
  doc.iterate((node, pos) => {
    if (found >= 0) return false
    if (!node.isPlot || !node.isTextblock) return true
    const index = node.textContent().indexOf(query)
    if (index >= 0) found = pos + 1 + index
    return true
  })
  if (found < 0) throw new Error(`text not found: ${query}`)
  return found
}

/**
 * Focuses the editor and selects the cell rectangle between two
 * `[row, column]` corners.
 */
export async function selectCells(
  handle: EditorHandle,
  [anchorRow, anchorColumn]: [number, number],
  [headRow, headColumn]: [number, number],
): Promise<void> {
  const cells = getCellPositions(getDoc(handle))
  handle.focus()
  const editor = handle.getEditor()
  const selection = CellSelection.create(
    editor.state.doc,
    cells[anchorRow][anchorColumn],
    cells[headRow][headColumn],
  )
  if (!selection) throw new Error('invalid cell selection')
  editor.dispatch({ selection })
  await expect
    .element(editorRoot.locate('.wg-selected-cell, .wg-selected-table').first())
    .toBeInTheDocument()
}

/**
 * Focuses the editor and selects from the start of the first text match of
 * `from` to the start of the first text match of `to`.
 */
export function selectText(handle: EditorHandle, from: string, to: string): void {
  const doc = getDoc(handle)
  handle.focus()
  handle.setSelection({
    type: 'text',
    anchor: getTextPosition(doc, from),
    head: getTextPosition(doc, to),
  })
}

/**
 * Focuses the editor and selects the first text match of `text`.
 */
export function selectTextMatch(handle: EditorHandle, text: string): void {
  const anchor = getTextPosition(getDoc(handle), text)
  handle.focus()
  handle.setSelection({ type: 'text', anchor, head: anchor + text.length })
}

/**
 * Focuses the editor and node-selects the block at `path`: one child index per
 * level, starting from the doc.
 */
export async function selectBlock(handle: EditorHandle, path: number[]): Promise<void> {
  let parent: GardNode = getDoc(handle)
  let contentStart = 0
  let anchor = 0
  for (const index of path) {
    if (!parent.isPlot) throw new Error('invalid block path')
    anchor = contentStart
    for (let i = 0; i < index; i++) {
      anchor += parent.content[i].length
    }
    parent = parent.content[index]
    contentStart = anchor + 1
  }
  handle.focus()
  handle.getEditor().dispatch({ selection: GardSelection.node(anchor, parent) })
  await expect.element(editorRoot.locate('.wg-selected-node')).toBeInTheDocument()
}
