import { describe, expect, it } from 'vitest'
import { GardState } from 'wordgard/state'

import { getSelectedText } from '../wordgard/clipboard.ts'
import { markdownToDoc } from '../wordgard/converters.ts'
import { schema } from '../wordgard/schema.ts'

function selection(markdown: string) {
  const doc = markdownToDoc(markdown.replaceAll(/<[ab]>/g, ''))
  let anchor = 0,
    head = 0
  markdownToDoc(markdown).iterate((node, pos) => {
    if (!node.isPlot || !node.isTextblock) return
    const text = node.textContent()
    if (text.includes('<a>')) anchor = pos + 1 + text.indexOf('<a>')
    if (text.includes('<b>')) head = pos + 1 + text.indexOf('<b>') - 3
    return false
  })
  return GardState.create({ doc, config: schema, selection: { anchor, head } })
}

describe('getSelectedText', () => {
  it('returns bare text for a selection inside one textblock', () => {
    expect(getSelectedText(selection('say <a>hello **bold**<b> end'))).toBe('hello **bold**')
  })

  it('returns an empty string for an empty selection', () => {
    expect(getSelectedText(selection('say <a><b>hello'))).toBe('')
  })

  it('keeps block markers for a multi-block selection', () => {
    expect(getSelectedText(selection('## <a>Title\n\n- one\n- two<b>'))).toBe(
      '## Title\n\n- one\n- two',
    )
  })

  it('keeps list markers when the selection spans list items partially', () => {
    expect(getSelectedText(selection('- first <a>item\n- second<b> item'))).toBe('- item\n- second')
  })
})
