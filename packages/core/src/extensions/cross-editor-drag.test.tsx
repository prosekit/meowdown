import { describe, expect, it } from 'vitest'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { markdownToDoc } from '../converters/md-to-doc.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

import { textToLeaves } from './builders.ts'
import {
  defineDropIndicator,
  getDraggedContent,
  removeMovedContent,
  startBlockDrag,
  type DropIndicatorOptions,
} from './cross-editor-drag.ts'
import { updateEditorConfig } from './editor-config.ts'

function setupEditor(markdown: string, containerId: string): Fixture {
  const fixture = setupFixture({ containerId })
  fixture.set(markdownToDoc(markdown))
  return fixture
}

function setupSource(markdown = 'Alpha\n\nBravo'): Fixture {
  return setupEditor(markdown, 'test-container')
}

function dragBlock(fixture: Fixture, position: number): DataTransfer {
  const dataTransfer = new DataTransfer()
  startBlockDrag(fixture.view, position, dataTransfer)
  return dataTransfer
}

function dragText(fixture: Fixture, from: number, to: number): DataTransfer {
  const dataTransfer = new DataTransfer()
  fixture.editor.dispatch({ selection: { anchor: from, head: to } })
  fixture.view.contentDOM.dispatchEvent(
    new DragEvent('dragstart', { dataTransfer, bubbles: true, cancelable: true }),
  )
  return dataTransfer
}

function fireAtBlock(
  fixture: Fixture,
  type: 'dragover' | 'drop',
  position: number,
  edge: 'top' | 'bottom',
  dataTransfer: DataTransfer,
): boolean {
  const element = fixture.view.nodeDOM(position) as HTMLElement
  const rect = element.getBoundingClientRect()
  const event = new DragEvent(type, {
    dataTransfer,
    bubbles: true,
    cancelable: true,
    clientX: rect.left + 1,
    clientY: edge === 'top' ? rect.top + 1 : rect.bottom - 1,
  })
  element.dispatchEvent(event)
  return event.defaultPrevented
}

function useDropIndicator(
  fixture: Fixture,
  shown: number[],
  onDrag?: DropIndicatorOptions['onDrag'],
): void {
  fixture.editor.use(defineDropIndicator({ onShow: ({ pos }) => void shown.push(pos), onDrag }))
  // Wordgard creates the plugins of a new extension on the next draw.
  fixture.view.flush()
}

// A constructed `DataTransfer` cannot carry a `dropEffect`, so these tests
// call `removeMovedContent` with the value a real `dragend` would report.
describe('removeMovedContent', () => {
  it('removes the dragged block after a move', () => {
    using source = setupSource()

    dragBlock(source, 0)
    removeMovedContent(source.view, 'move')

    expect(docToMarkdown(source.doc)).toBe('Bravo\n')
    expect(getDraggedContent(source.state)).toBeUndefined()
  })

  it('removes a dragged text selection after a move', () => {
    using source = setupSource('Alpha Bravo')

    // "Alpha " carries no dragged node, so the source delete goes through the
    // text range.
    dragText(source, 1, 7)
    removeMovedContent(source.view, 'move')

    expect(docToMarkdown(source.doc)).toBe('Bravo\n')
  })

  it('leaves an empty paragraph after the only block moves out', () => {
    using source = setupSource('Alpha')

    dragBlock(source, 0)
    removeMovedContent(source.view, 'move')

    expect(source.doc.content).toHaveLength(1)
    expect(source.doc.textContent()).toBe('')
  })

  it('keeps the block after a copy', () => {
    using source = setupSource()

    dragBlock(source, 0)
    removeMovedContent(source.view, 'copy')

    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('keeps the block after a rejected or canceled drop', () => {
    using source = setupSource()

    dragBlock(source, 0)
    removeMovedContent(source.view, 'none')

    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('keeps the block when the drag event carries no data transfer', () => {
    using source = setupSource()

    dragBlock(source, 0)
    removeMovedContent(source.view, undefined)

    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('leaves an editor alone when it is not the drag source', () => {
    using source = setupSource()
    using bystander = setupEditor('Echo', 'test-container-bystander')

    dragBlock(source, 0)
    removeMovedContent(bystander.view, 'move')

    expect(docToMarkdown(bystander.doc)).toBe('Echo\n')
    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('leaves the source alone when its doc changed during the drag', () => {
    using source = setupSource()

    dragBlock(source, 0)
    // Editing the dragged block makes the dragstart-time node stale.
    source.editor.dispatch({ changes: { from: 1, insert: textToLeaves('Zulu ') } })
    removeMovedContent(source.view, 'move')

    expect(docToMarkdown(source.doc)).toBe('Zulu Alpha\n\nBravo\n')
  })

  it('leaves a read-only source alone', () => {
    using source = setupSource()

    updateEditorConfig(source.editor, { readOnly: true })
    dragBlock(source, 0)
    removeMovedContent(source.view, 'move')

    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })
})

describe('defineDropIndicator', () => {
  it('shows the nearest block boundary and moves the block there', async () => {
    using source = setupSource()
    const shown: number[] = []
    useDropIndicator(source, shown)

    const dataTransfer = dragBlock(source, 0)
    expect(fireAtBlock(source, 'dragover', 7, 'bottom', dataTransfer)).toBe(true)
    expect(shown).toEqual([14])
    fireAtBlock(source, 'drop', 7, 'bottom', dataTransfer)

    expect(docToMarkdown(source.doc)).toBe('Bravo\n\nAlpha\n')
    // A drop inside the editor already moved the block, so the `dragend` that
    // follows must not delete it again.
    await expect.poll(() => getDraggedContent(source.state)).toBeUndefined()
    removeMovedContent(source.view, 'move')
    expect(docToMarkdown(source.doc)).toBe('Bravo\n\nAlpha\n')
    source.editor.commands.undo()
    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('leaves a block that drops onto itself in place', () => {
    using source = setupSource()
    const shown: number[] = []
    useDropIndicator(source, shown)

    const dataTransfer = dragBlock(source, 0)
    fireAtBlock(source, 'dragover', 0, 'top', dataTransfer)
    fireAtBlock(source, 'drop', 0, 'top', dataTransfer)

    expect(shown).toEqual([])
    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('skips a position that a handler disallows', () => {
    using source = setupSource()
    const shown: number[] = []
    useDropIndicator(source, shown, ({ pos }) => pos !== 14)

    fireAtBlock(source, 'dragover', 7, 'bottom', dragText(source, 1, 3))

    expect(shown).toEqual([7])
  })

  it('moves a list item into another editor', () => {
    using source = setupSource('- one\n- two')
    using target = setupEditor('Charlie', 'test-container-target')
    target.editor.use(defineDropIndicator({}))

    const dataTransfer = dragBlock(source, 0)
    fireAtBlock(target, 'dragover', 0, 'top', dataTransfer)
    fireAtBlock(target, 'drop', 0, 'top', dataTransfer)
    removeMovedContent(source.view, 'move')

    expect(docToMarkdown(target.doc)).toBe('- one\n\nCharlie\n')
    expect(docToMarkdown(source.doc)).toBe('- two\n')
  })
})
