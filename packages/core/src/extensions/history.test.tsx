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
  it('starts a new event for text typed after a pause', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('d')
    await sleep(300)
    await userEvent.keyboard('e')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abcd\n')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abc\n')
  })

  it('starts a new event for text typed at another position', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('d')
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    await userEvent.keyboard('x')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abcd\n')
  })
})
