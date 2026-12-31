import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'

import { setupCodeEditor } from '../wordgard/code-fixture.ts'
import { markdownToDoc } from '../wordgard/converters.ts'
import { Paragraph, documentSchema } from '../wordgard/schema.ts'

const modEnter = '{ControlOrMeta>}{Enter}{/ControlOrMeta}'
const shiftEnter = '{Shift>}{Enter}{/Shift}'

describe.each([
  ['Mod-Enter', modEnter],
  ['Shift-Enter', shiftEnter],
])('%s at the end of a code block', (_name, keys) => {
  it('adds a paragraph below the last block and moves the caret into it', async () => {
    const source = '~~~js\ncode\n~~~'
    using fixture = setupCodeEditor(source, 4)
    await userEvent.keyboard(keys + 'X')
    expect(fixture.doc.eq(markdownToDoc(source + '\n\nX'))).toBe(true)
  })

  it('reuses an empty paragraph that already sits below', async () => {
    const source = '~~~\ncode\n~~~'
    const tail = keys === modEnter ? '\n\nafter' : ''
    const doc = markdownToDoc(source + tail)
    using fixture = setupCodeEditor(
      documentSchema.doc([doc.content[0], Paragraph.create(), ...doc.content.slice(1)]),
      4,
    )
    await userEvent.keyboard(keys + 'X')
    expect(fixture.doc.eq(markdownToDoc(source + '\n\nX' + tail))).toBe(true)
  })
})

describe('Mod-Enter at the end of a code block', () => {
  it.each([
    ['between two code blocks', '~~~\ntwo\n~~~'],
    ['above an empty heading', '#'],
    ['above a non-empty paragraph', 'after'],
  ])('adds a paragraph %s', async (_name, after) => {
    const source = '~~~\ncode\n~~~'
    using fixture = setupCodeEditor(source + '\n\n' + after, 4)
    await userEvent.keyboard(modEnter + 'X')
    expect(fixture.doc.eq(markdownToDoc(source + '\n\nX\n\n' + after))).toBe(true)
  })

  it('stays inside the blockquote that holds the code block', async () => {
    const source = '> ~~~\n> code\n> ~~~'
    using fixture = setupCodeEditor(source, 4)
    await userEvent.keyboard(modEnter + 'X')
    expect(fixture.doc.eq(markdownToDoc(source + '\n>\n> X'))).toBe(true)
  })

  it('keeps the trailing newlines of the code', async () => {
    const doc = markdownToDoc('~~~\ncode\n\n~~~')
    using fixture = setupCodeEditor(doc, 5)
    await userEvent.keyboard(modEnter)
    expect(fixture.doc.eq(documentSchema.doc([...doc.content, Paragraph.create()]))).toBe(true)
  })
})
