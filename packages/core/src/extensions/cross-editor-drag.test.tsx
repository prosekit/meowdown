import { startBlockDrag, startTextDrag } from '@meowdown/vitest/drag-events'
import { describe, expect, it } from 'vitest'
import { Leaf } from 'wordgard/doc'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

import { removeMovedContent } from './cross-editor-drag.ts'
import { updateEditorConfig } from './editor-config.ts'

function setupEditor(markdown: string, containerId: string): Fixture {
  const fixture = setupFixture({ containerId })
  fixture.set(markdownToDoc(markdown, { schema: fixture.schema }))
  return fixture
}

function setupSource(markdown = 'Alpha\n\nBravo'): Fixture {
  return setupEditor(markdown, 'test-container')
}

// A constructed `DataTransfer` cannot carry a `dropEffect`, so these tests
// call `removeMovedContent` with the value a real `dragend` would report.
describe('removeMovedContent', () => {
  it('removes the dragged block after a move', () => {
    using source = setupSource()

    startBlockDrag(source.wg, 0)
    removeMovedContent(source.wg, 'move')

    expect(docToMarkdown(source.doc)).toBe('Bravo\n')
  })

  it('removes a dragged text selection after a move', () => {
    using source = setupSource('Alpha Bravo')

    startTextDrag(source.wg, 1, 7)
    removeMovedContent(source.wg, 'move')

    expect(docToMarkdown(source.doc)).toBe('Bravo\n')
  })

  it('keeps the block after a copy', () => {
    using source = setupSource()

    startBlockDrag(source.wg, 0)
    removeMovedContent(source.wg, 'copy')

    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('keeps the block after a rejected or canceled drop', () => {
    using source = setupSource()

    startBlockDrag(source.wg, 0)
    removeMovedContent(source.wg, 'none')

    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('keeps the block when the drag event carries no data transfer', () => {
    using source = setupSource()

    startBlockDrag(source.wg, 0)
    removeMovedContent(source.wg, undefined)

    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('leaves an editor alone when it is not the drag source', () => {
    using source = setupSource()
    using bystander = setupEditor('Echo', 'test-container-bystander')

    startBlockDrag(source.wg, 0)
    removeMovedContent(bystander.wg, 'move')

    expect(docToMarkdown(bystander.doc)).toBe('Echo\n')
    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('leaves the source alone when its doc changed during the drag', () => {
    using source = setupSource()

    startBlockDrag(source.wg, 0)
    // Editing the dragged block makes the dragstart-time positions stale.
    source.wg.dispatch({ changes: { from: 1, to: 1, insert: [Leaf.text('Zulu ')] } })
    removeMovedContent(source.wg, 'move')

    expect(docToMarkdown(source.doc)).toBe('Zulu Alpha\n\nBravo\n')
  })

  it('leaves a read-only source alone', () => {
    using source = setupSource()

    updateEditorConfig(source.editor, { readOnly: true })
    startBlockDrag(source.wg, 0)
    removeMovedContent(source.wg, 'move')

    expect(docToMarkdown(source.doc)).toBe('Alpha\n\nBravo\n')
  })
})
