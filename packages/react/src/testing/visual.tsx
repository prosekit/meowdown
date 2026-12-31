import { Cell, HeaderCell, isTextLeaf, TableRow } from '@meowdown/core'
import type { ReactNode } from 'react'
import { expect } from 'vitest'
import { render } from 'vitest-browser-react'
import { page } from 'vitest/browser'
import type { Node, Plot } from 'wordgard/doc'

import type { EditorHandle } from '../components/types.ts'

import { unhover } from './mouse.ts'

const FRAME_TEST_ID = 'visual-frame'

const frame = page.getByTestId(FRAME_TEST_ID)
const editorRoot = page.locate('.meowdown-content')

const VARIANTS = [
  { viewport: 'desktop', width: 900, height: 600, theme: 'light' },
  { viewport: 'mobile', width: 390, height: 844, theme: 'dark' },
] as const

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

export async function expectScreenshots(name: string): Promise<void> {
  const root = document.documentElement
  await unhover()
  try {
    for (const variant of VARIANTS) {
      await page.viewport(variant.width, variant.height)
      const contentHeight = frame.element().scrollHeight
      if (contentHeight > variant.height) {
        await page.viewport(variant.width, contentHeight)
      }
      root.style.colorScheme = variant.theme
      await expect
        .element(frame)
        .toMatchScreenshot(`${name}/${variant.viewport}-${variant.theme}`, {
          screenshotOptions: { caret: 'initial' },
        })
    }
  } finally {
    root.style.colorScheme = ''
    await page.viewport(900, 600)
  }
}

export function createImageUrl(width: number, height: number, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/><circle cx="50%" cy="50%" r="${Math.min(width, height) / 4}" fill="white" fill-opacity="0.6"/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function getDoc(handle: EditorHandle): Plot.Doc {
  const editor = handle.getEditor()
  if (!editor) throw new Error('editor not mounted')
  return editor.state.doc
}

function getCellPositions(doc: Plot.Doc): number[][] {
  const rows: number[][] = []
  doc.iterate(0, doc.length, (node, pos) => {
    if (node.isPlot && node.type === TableRow.type) {
      rows.push([])
    } else if (node.isPlot && (node.type === Cell.type || node.type === HeaderCell.type)) {
      rows.at(-1)?.push(pos)
      return false
    }
  })
  return rows
}

function getTextPosition(doc: Plot.Doc, query: string): number {
  let found = -1
  doc.iterate(0, doc.length, (node, pos) => {
    if (found >= 0) return false
    const index = isTextLeaf(node) ? node.param.indexOf(query) : -1
    if (index >= 0) found = pos + index
  })
  if (found < 0) throw new Error(`text not found: ${query}`)
  return found
}

export async function selectCells(
  handle: EditorHandle,
  [anchorRow, anchorColumn]: [number, number],
  [headRow, headColumn]: [number, number],
): Promise<void> {
  const cells = getCellPositions(getDoc(handle))
  handle.focus()
  handle.setSelection({
    type: 'cell',
    anchor: cells[anchorRow][anchorColumn],
    head: cells[headRow][headColumn],
  })
  await expect
    .element(editorRoot.locate('.selectedCell, .wg-selected-cell').first())
    .toBeInTheDocument()
}

export function selectText(handle: EditorHandle, from: string, to: string): void {
  const doc = getDoc(handle)
  handle.focus()
  handle.setSelection({
    type: 'text',
    anchor: getTextPosition(doc, from),
    head: getTextPosition(doc, to),
  })
}

export function selectTextMatch(handle: EditorHandle, text: string): void {
  const anchor = getTextPosition(getDoc(handle), text)
  handle.focus()
  handle.setSelection({ type: 'text', anchor, head: anchor + text.length })
}

export async function selectBlock(handle: EditorHandle, path: number[]): Promise<void> {
  let parent: Node = getDoc(handle)
  let contentStart = 0
  let anchor = 0
  for (const index of path) {
    if (parent.isLeaf) throw new Error('Cannot descend into leaf node')
    anchor = contentStart
    for (let i = 0; i < index; i++) {
      anchor += parent.content[i].length
    }
    parent = parent.content[index]
    contentStart = anchor + 1
  }
  handle.focus()
  handle.setSelection({ type: 'node', anchor, head: anchor })
  await expect.element(editorRoot.locate('.wg-selected-node, [data-selected]')).toBeInTheDocument()
}
