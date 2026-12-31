import { writeClipboard } from '@meowdown/vitest/clipboard'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Slice } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'

import { defineClipboard, serializeClipboardSlice } from '../wordgard/clipboard.ts'
import { docToMarkdown, markdownToDoc } from '../wordgard/converters.ts'
import { schema } from '../wordgard/schema.ts'

function serializeToClipboardHTML(markdown: string) {
  return serializeClipboardSlice(Slice.get(markdownToDoc(markdown), 0)).html
}

async function roundTripThroughClipboard(markdown: string) {
  const html = serializeToClipboardHTML(markdown)
  await writeClipboard({ 'text/html': html })
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, defineClipboard()],
    doc: markdownToDoc(''),
  })
  try {
    editor.focus()
    await userEvent.paste()
    return docToMarkdown(editor.state.doc)
  } finally {
    editor.dom.remove()
  }
}

describe('list clipboard serializer', () => {
  it('keeps the round task marker in the clipboard HTML', () => {
    const html = serializeToClipboardHTML('+ [ ] Task')
    expect(html).toContain('data-meowdown-source')
    expect(html).toContain('data-list-kind="task"')
    expect(html).toContain('data-list-marker="+"')
  })

  it('round-trips a round task', async () => {
    expect(await roundTripThroughClipboard('+ [ ] Task')).toBe('+ [ ] Task\n')
  })

  it('round-trips a checked round task', async () => {
    expect(await roundTripThroughClipboard('+ [x] Task')).toBe('+ [x] Task\n')
  })

  it('round-trips a star bullet', async () => {
    expect(await roundTripThroughClipboard('* item')).toBe('* item\n')
  })

  it('round-trips a parenthesis ordered item', async () => {
    expect(await roundTripThroughClipboard('3) item')).toBe('3) item\n')
  })

  it('round-trips an uppercase checked task', async () => {
    expect(await roundTripThroughClipboard('- [X] done')).toBe('- [X] done\n')
  })

  it('round-trips a wide marker gap', async () => {
    expect(await roundTripThroughClipboard('-   spaced')).toBe('-   spaced\n')
  })

  it('round-trips a square task unchanged', async () => {
    expect(await roundTripThroughClipboard('- [ ] Task')).toBe('- [ ] Task\n')
  })
})
