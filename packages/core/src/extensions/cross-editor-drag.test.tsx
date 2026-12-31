import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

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

describe('block drag with the mouse', () => {
  const handle = page.getByTestId('test-drag-handle')

  // A draggable element outside the editor that drags the block at `pos`, the
  // way the block handle does.
  function createHandle(source: Fixture, pos: number): Disposable {
    const element = document.createElement('div')
    element.draggable = true
    element.dataset.testid = 'test-drag-handle'
    element.textContent = 'handle'
    element.addEventListener('dragstart', (event) => {
      startBlockDrag(source.view, pos, event.dataTransfer)
    })
    document.body.prepend(element)
    return { [Symbol.dispose]: () => element.remove() }
  }

  function trackIndicator(fixture: Fixture, onDrag?: DropIndicatorOptions['onDrag']): number[] {
    const shown: number[] = []
    fixture.editor.use(defineDropIndicator({ onDrag, onShow: ({ pos }) => void shown.push(pos) }))
    return shown
  }

  async function dropOn(fixture: Fixture, text: string, edge: 'top' | 'bottom'): Promise<void> {
    const block = page.elementLocator(fixture.dom).getByText(text, { exact: true })
    const { height } = block.element().getBoundingClientRect()
    await userEvent.dragAndDrop(handle, block, {
      targetPosition: { x: 5, y: edge === 'top' ? 2 : height - 2 },
    })
  }

  it('shows the nearest block boundary and moves the block there', async () => {
    using source = setupSource()
    using dragHandle = createHandle(source, 0)
    void dragHandle
    const shown = trackIndicator(source)

    await dropOn(source, 'Bravo', 'bottom')

    expect(shown.at(-1)).toBe(14)
    expect(docToMarkdown(source.doc)).toBe('Bravo\n\nAlpha\n')
    source.editor.commands.undo()
    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('leaves a block that drops onto itself in place', async () => {
    using source = setupSource()
    using dragHandle = createHandle(source, 0)
    void dragHandle
    const shown = trackIndicator(source)

    await dropOn(source, 'Alpha', 'top')

    // The original showed the indicator above the block.
    expect(shown).toEqual([])
    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('skips a position that a handler disallows', async () => {
    using source = setupSource()
    using dragHandle = createHandle(source, 0)
    void dragHandle
    const shown = trackIndicator(source, ({ pos }) => pos !== 14)

    await dropOn(source, 'Bravo', 'bottom')

    expect(shown).not.toContain(14)
  })

  it('moves a block into another editor', async () => {
    using source = setupSource()
    using target = setupEditor('Charlie', 'test-container-target')
    using dragHandle = createHandle(source, 0)
    void dragHandle
    const shown = trackIndicator(target)

    await dropOn(target, 'Charlie', 'top')

    expect(shown.at(-1)).toBe(0)
    expect(docToMarkdown(source.doc)).toBe('Bravo\n')
    expect(docToMarkdown(target.doc)).toBe('Alpha\n\nCharlie\n')
  })

  it('leaves an empty paragraph after the only block moves out', async () => {
    using source = setupSource('Alpha')
    using target = setupEditor('Charlie', 'test-container-target')
    using dragHandle = createHandle(source, 0)
    void dragHandle
    trackIndicator(target)

    await dropOn(target, 'Charlie', 'top')

    expect(source.doc.eq(source.n.doc(source.n.paragraph()))).toBe(true)
  })

  it('moves a list item into another editor', async () => {
    using source = setupSource('- one\n- two')
    using target = setupEditor('Charlie', 'test-container-target')
    using dragHandle = createHandle(source, 0)
    void dragHandle
    trackIndicator(target)

    await dropOn(target, 'Charlie', 'top')

    expect(docToMarkdown(source.doc)).toBe('- two\n')
    expect(docToMarkdown(target.doc)).toBe('- one\n\nCharlie\n')
  })

  it('moves a list item into the item it drops on', async () => {
    using source = setupSource('- one\n- two\n- three')
    using dragHandle = createHandle(source, 0)
    void dragHandle
    trackIndicator(source)

    await dropOn(source, 'two', 'bottom')

    expect(docToMarkdown(source.doc)).toBe('- two\n  - one\n- three\n')
  })
})
