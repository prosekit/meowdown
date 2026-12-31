import { describe, expect, it } from 'vitest'
import { Leaf } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardState, GardSelection } from 'wordgard/state'

import { docToMarkdown, markdownToDoc } from '../wordgard/converters.ts'
import {
  defineCrossEditorDrag,
  getDragBlock,
  startBlockDrag,
  startTextDrag,
  endBlockDrag,
} from '../wordgard/drag.ts'
import { schema } from '../wordgard/schema.ts'

function setupSource(markdown = 'Alpha\n\nBravo', readOnly = false, head = 1) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, defineCrossEditorDrag(), GardState.readOnly.of(readOnly)],
    doc: markdownToDoc(markdown),
    selection: GardSelection.range(1, head),
  })
  return {
    editor,
    [Symbol.dispose]() {
      endBlockDrag(editor, 'none')
      editor.dom.remove()
    },
  }
}
function dragFirst(editor: Wordgard) {
  const dom = editor.nodeDOM(0)
  const block = dom && getDragBlock(editor, dom)
  if (!block) throw new Error('Expected draggable block')
  return startBlockDrag(editor, block, new DataTransfer())
}

describe('removeMovedContent', () => {
  it('removes the dragged block after a move', () => {
    using source = setupSource()

    dragFirst(source.editor)
    endBlockDrag(source.editor, 'move')

    expect(docToMarkdown(source.editor.state.doc)).toBe('Bravo\n')
    endBlockDrag(source.editor, 'move')
    expect(docToMarkdown(source.editor.state.doc)).toBe('Bravo\n')
  })

  it('removes a dragged text selection after a move', () => {
    using source = setupSource('Alpha Bravo', false, 7)

    startTextDrag(source.editor)
    endBlockDrag(source.editor, 'move')

    expect(docToMarkdown(source.editor.state.doc)).toBe('Bravo\n')
  })

  it('keeps the block after a copy', () => {
    using source = setupSource()

    dragFirst(source.editor)
    endBlockDrag(source.editor, 'copy')

    expect(docToMarkdown(source.editor.state.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('keeps the block after a rejected or canceled drop', () => {
    using source = setupSource()

    dragFirst(source.editor)
    endBlockDrag(source.editor, 'none')

    expect(docToMarkdown(source.editor.state.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('keeps the block when the drag event carries no data transfer', () => {
    using source = setupSource()

    dragFirst(source.editor)
    endBlockDrag(source.editor, undefined)

    expect(docToMarkdown(source.editor.state.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('leaves an editor alone when it is not the drag source', () => {
    using source = setupSource()
    using bystander = setupSource('Echo')

    dragFirst(source.editor)
    endBlockDrag(bystander.editor, 'move')

    expect(docToMarkdown(bystander.editor.state.doc)).toBe('Echo\n')
    expect(docToMarkdown(source.editor.state.doc)).toBe('Alpha\n\nBravo\n')
  })

  it('leaves the source alone when its doc changed during the drag', () => {
    using source = setupSource()

    dragFirst(source.editor)
    // Editing the dragged block makes the dragstart-time positions stale.
    source.editor.dispatch({ changes: { from: 1, insert: [Leaf.text('Zulu ')] } })
    endBlockDrag(source.editor, 'move')

    expect(docToMarkdown(source.editor.state.doc)).toBe('Zulu Alpha\n\nBravo\n')
  })

  it('leaves a read-only source alone', () => {
    using source = setupSource(undefined, true)

    dragFirst(source.editor)
    endBlockDrag(source.editor, 'move')

    expect(docToMarkdown(source.editor.state.doc)).toBe('Alpha\n\nBravo\n')
  })
})
