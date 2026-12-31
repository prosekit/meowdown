import { sleep } from '@ocavue/utils'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture } from '../testing/index.ts'

function setupAtEnd(text: string) {
  const fixture = setupFixture()
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(`${text}<a>`)))
  fixture.view.focus()
  return fixture
}

describe('undo grouping', () => {
  it('joins Enter with the text typed around it', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('de{Enter}fg')
    expect(docToMarkdown(fixture.doc)).toBe('abcde\n\nfg\n')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abc\n')
  })

  it('starts a new event for text typed after a pause', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('de')
    await sleep(300)
    await userEvent.keyboard('fg')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abcde\n')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abc\n')
  })

  it('starts a new event for text typed at another position', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('de{ArrowLeft}{ArrowLeft}{ArrowLeft}x')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abcde\n')
  })

  it('separates the list marker from the text of the item', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('{Enter}- fg')
    expect(docToMarkdown(fixture.doc)).toBe('abc\n\n- fg\n')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abc\n\n-\n')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abc\n')
  })
})
