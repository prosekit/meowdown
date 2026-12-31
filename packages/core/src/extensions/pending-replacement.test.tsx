import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Leaf } from 'wordgard/doc'

import {
  mountEditor,
  getPendingReplacement,
  definePendingReplacementHandler,
  type PendingReplacementEvent,
} from '../wordgard.ts'

function setupPending(initialMarkdown = 'say hello end', anchor = 5) {
  const handle = mountEditor(document.body, {
    initialMarkdown,
    initialSelection: { anchor, head: anchor + 5 },
  })
  const editor = handle.getEditor()
  return { handle, editor, [Symbol.dispose]: handle.destroy }
}

function selectionRange(editor: { state: { selection: { from: number; to: number } } }) {
  const { from, to } = editor.state.selection
  return { from, to }
}

describe('pending replacement', () => {
  it('stages and accumulates text without touching the document', () => {
    using fixture = setupPending()
    const { editor, handle } = fixture
    const before = handle.getMarkdown()

    const { from, to } = selectionRange(editor)
    expect(handle.startPendingReplacement({ from, to, mode: 'replace' })).toBe(true)
    handle.appendPendingReplacementText('good')
    handle.appendPendingReplacementText('bye')

    expect(getPendingReplacement(editor.state)).toEqual({
      from,
      to,
      mode: 'replace',
      text: 'goodbye',
    })
    expect(handle.getMarkdown()).toBe(before)
  })

  it('discard clears the stage and leaves the document byte-identical', () => {
    using fixture = setupPending()
    const { editor, handle } = fixture
    const before = handle.getMarkdown()

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'replace' })
    handle.appendPendingReplacementText('goodbye')
    expect(handle.discardPendingReplacement()).toBe(true)

    expect(getPendingReplacement(editor.state)).toBeNull()
    expect(handle.getMarkdown()).toBe(before)
  })

  it('accepts a single-paragraph result inline, keeping the paragraph whole', () => {
    using fixture = setupPending()
    const { editor, handle } = fixture

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'replace' })
    handle.appendPendingReplacementText('goodbye **friend**')
    expect(handle.acceptPendingReplacement()).toBe(true)

    expect(editor.state.doc.content.length).toBe(1)
    expect(editor.state.doc.textContent()).toBe('say goodbye **friend** end')
    expect(getPendingReplacement(editor.state)).toBeNull()
  })

  it('accepts a multi-block result as blocks', () => {
    using fixture = setupPending('hello', 1)
    const { editor, handle } = fixture

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'replace' })
    handle.appendPendingReplacementText('- one\n- two')
    handle.acceptPendingReplacement()

    expect(handle.getMarkdown()).toBe('- one\n- two\n')
  })

  it('accepts with a mode override (insert-below on a replace stage)', () => {
    using fixture = setupPending()
    const { editor, handle } = fixture

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'replace' })
    handle.appendPendingReplacementText('a summary')
    expect(handle.acceptPendingReplacement({ mode: 'append' })).toBe(true)

    expect(handle.getMarkdown()).toBe('say hello end\n\na summary\n')
  })

  it('accepts in append mode after the source block', () => {
    using fixture = setupPending('first\n\nlast', 1)
    const { editor, handle } = fixture

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'append' })
    handle.appendPendingReplacementText('continued')
    handle.acceptPendingReplacement()

    expect(handle.getMarkdown()).toBe('first\n\ncontinued\n\nlast\n')
  })

  it('refuses to accept an empty stage', () => {
    using fixture = setupPending('hello', 1)
    const { editor, handle } = fixture

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'replace' })
    expect(handle.acceptPendingReplacement()).toBe(false)
    handle.appendPendingReplacementText('   ')
    expect(handle.acceptPendingReplacement()).toBe(false)
  })

  it('remaps the staged range through other edits', () => {
    using fixture = setupPending()
    const { editor, handle } = fixture

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'replace' })
    handle.appendPendingReplacementText('goodbye')
    editor.dispatch({ changes: { from: 1, insert: [Leaf.text('X')] } })

    const pending = getPendingReplacement(editor.state)
    expect(pending?.text).toBe('goodbye')
    expect(pending && editor.state.doc.textContent({ from: pending.from, to: pending.to })).toBe(
      'hello',
    )

    handle.acceptPendingReplacement()
    expect(editor.state.doc.textContent()).toBe('Xsay goodbye end')
  })

  it('discards a replace stage when its source range is deleted', () => {
    using fixture = setupPending()
    const { editor, handle } = fixture

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'replace' })
    handle.appendPendingReplacementText('goodbye')
    editor.dispatch({ changes: editor.state.selection.replaceWith(Leaf.text('!')) })

    expect(getPendingReplacement(editor.state)).toBeNull()
    expect(editor.state.doc.textContent()).toBe('say ! end')
  })

  it('restarting the stage resets the accumulated text (retry)', () => {
    using fixture = setupPending('hello', 1)
    const { editor, handle } = fixture

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'replace' })
    handle.appendPendingReplacementText('first attempt')
    handle.startPendingReplacement({ from, to, mode: 'replace' })

    expect(getPendingReplacement(editor.state)?.text).toBe('')
  })

  it('rejects an out-of-range or empty replace stage', () => {
    using fixture = setupPending('hello', 1)
    const { handle } = fixture

    expect(handle.startPendingReplacement({ from: 1, to: 999, mode: 'replace' })).toBe(false)
    expect(handle.startPendingReplacement({ from: 2, to: 2, mode: 'replace' })).toBe(false)
    expect(handle.startPendingReplacement({ from: 2, to: 2, mode: 'append' })).toBe(true)
  })

  it('reports updates and the outcome to a handler', () => {
    using fixture = setupPending('hello', 1)
    const { editor, handle } = fixture
    const events: PendingReplacementEvent[] = []
    handle.install(
      definePendingReplacementHandler((event) => {
        events.push(event)
      }),
    )

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'replace' })
    handle.appendPendingReplacementText('goodbye')
    handle.acceptPendingReplacement()

    expect(events.map((event) => event.type)).toEqual(['update', 'update', 'ended'])
    const last = events.at(-1)
    expect(last?.type === 'ended' && last.outcome).toBe('accepted')

    handle.startPendingReplacement({ from: 1, to: 2, mode: 'replace' })
    handle.discardPendingReplacement()
    const final = events.at(-1)
    expect(final?.type === 'ended' && final.outcome).toBe('discarded')
  })

  it('Escape discards the stage', async () => {
    using fixture = setupPending()
    const { editor, handle } = fixture
    const before = handle.getMarkdown()

    const { from, to } = selectionRange(editor)
    handle.startPendingReplacement({ from, to, mode: 'replace' })
    handle.appendPendingReplacementText('goodbye')

    editor.focus()
    await userEvent.keyboard('{Escape}')

    expect(getPendingReplacement(editor.state)).toBeNull()
    expect(handle.getMarkdown()).toBe(before)
  })
})
