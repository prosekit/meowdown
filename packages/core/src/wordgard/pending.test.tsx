import '../testing/locator.ts'

import { expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'
import { history, undo } from 'wordgard/history'

import { markdownToDoc, docToMarkdown } from './converters.ts'
import {
  acceptPendingReplacement,
  appendPendingReplacementText,
  definePendingReplacementHandler,
  discardPendingReplacement,
  getPendingReplacement,
  pendingEditing,
  startPendingReplacement,
  type PendingReplacementEvent,
  type PendingReplacementMode,
} from './pending.ts'
import { schema } from './schema.ts'

function setupPending(markdown = 'say hello end', anchor = 5, head = 10) {
  const events: PendingReplacementEvent[] = []
  const editor = Wordgard.create({
    parent: document.body,
    config: [
      schema,
      history(),
      pendingEditing,
      definePendingReplacementHandler((event) => {
        events.push(event)
      }),
    ],
    doc: markdownToDoc(markdown),
    selection: { anchor, head },
  })
  editor.focus()
  return {
    editor,
    events,
    start: (from = anchor, to = head, mode: PendingReplacementMode = 'replace') => {
      return Command.dispatch(editor, Command.bind(startPendingReplacement, { from, to, mode }))
    },
    append: (text: string) => {
      return Command.dispatch(editor, Command.bind(appendPendingReplacementText, text))
    },
    accept: (mode?: PendingReplacementMode) => {
      return Command.dispatch(editor, Command.bind(acceptPendingReplacement, { mode }))
    },
    markdown: () => docToMarkdown(editor.state.doc),
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

it('streams into a highlighted stage, retries and discards it without modifying Markdown', async () => {
  using fixture = setupPending()
  const { editor, start, append, events, markdown } = fixture
  expect(start()).toBe(true)
  append('good')
  append('bye')
  expect(getPendingReplacement(editor.state)).toEqual({
    from: 5,
    to: 10,
    text: 'goodbye',
    mode: 'replace',
  })
  await expect.element(page.getByTestId('pending-replacement-source')).toHaveTextContent('hello')
  expect(markdown()).toBe('say hello end\n')
  start()
  expect(getPendingReplacement(editor.state)?.text).toBe('')
  await userEvent.keyboard('{Escape}')
  expect(getPendingReplacement(editor.state)).toBeNull()
  expect(markdown()).toBe('say hello end\n')
  expect(events.at(-1)).toMatchObject({ type: 'ended', outcome: 'discarded' })
})

it('accepts inline formatting in one undo step and reports completion', () => {
  using fixture = setupPending()
  const { start, append, accept, editor, events, markdown } = fixture
  start()
  append('goodbye **friend**')
  expect(accept()).toBe(true)
  expect(markdown()).toBe('say goodbye **friend** end\n')
  expect(events.map((event) => event.type)).toEqual(['update', 'update', 'ended'])
  expect(events.at(-1)).toMatchObject({ outcome: 'accepted' })
  expect(Command.dispatch(editor, undo)).toBe(true)
  expect(markdown()).toBe('say hello end\n')
  expect(getPendingReplacement(editor.state)).toBeNull()
})

it('replaces an entire paragraph with parsed list blocks', () => {
  using fixture = setupPending('hello', 1, 6)
  const { start, append, accept, markdown } = fixture
  start()
  append('- one\n- two')
  expect(accept()).toBe(true)
  expect(markdown()).toBe('- one\n- two\n')
})

it('inserts below the source block and permits an append override', () => {
  using fixture = setupPending('first\n\nlast', 1, 6)
  const { start, append, accept, markdown } = fixture
  start(1, 6, 'append')
  append('continued')
  accept()
  expect(markdown()).toBe('first\n\ncontinued\n\nlast\n')
  start()
  append('summary')
  accept('append')
  expect(markdown()).toBe('first\n\nsummary\n\ncontinued\n\nlast\n')
})

it('refuses invalid ranges and empty drafts', () => {
  using fixture = setupPending()
  const { editor, start, append, accept } = fixture
  expect(start(2, 999)).toBe(false)
  expect(start(2, 2)).toBe(false)
  expect(start(2, 2, 'append')).toBe(true)
  expect(accept()).toBe(false)
  append('   ')
  expect(accept()).toBe(false)
  expect(Command.dispatch(editor, discardPendingReplacement)).toBe(true)
  expect(append('missing')).toBe(false)
})

it('maps an insertion before the source', async () => {
  using fixture = setupPending('say hello end', 1, 1)
  const { editor, start, append, accept, markdown } = fixture
  start(5, 10)
  append('goodbye')
  await userEvent.keyboard('X')
  expect(getPendingReplacement(editor.state)).toMatchObject({ from: 6, to: 11 })
  accept()
  expect(markdown()).toBe('Xsay goodbye end\n')
})

it('discards a replaced source', async () => {
  using fixture = setupPending()
  const { editor, start, append, markdown } = fixture
  start()
  append('goodbye')
  await userEvent.keyboard('!')
  expect(getPendingReplacement(editor.state)).toBeNull()
  expect(markdown()).toBe('say ! end\n')
})
