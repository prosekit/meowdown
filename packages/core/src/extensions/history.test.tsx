import { sleep } from '@ocavue/utils'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { markdownToDoc } from '../converters/md-to-doc.ts'
import { setupFixture } from '../testing/index.ts'

const undo = () => userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')

function setupAtEnd(markdown: string) {
  const fixture = setupFixture()
  fixture.set(markdownToDoc(markdown))
  fixture.editor.commands.selectText(fixture.doc.contentLength - 1)
  fixture.view.focus()
  return fixture
}

describe('undo grouping', () => {
  it('joins Enter with the text typed around it', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('de{Enter}fg')
    expect(docToMarkdown(fixture.doc)).toBe('abcde\n\nfg\n')
    await undo()
    expect(docToMarkdown(fixture.doc)).toBe('abc\n')
  })

  it('starts a new event for text typed after a pause', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('de')
    await sleep(300)
    await userEvent.keyboard('fg')
    await undo()
    expect(docToMarkdown(fixture.doc)).toBe('abcde\n')
    await undo()
    expect(docToMarkdown(fixture.doc)).toBe('abc\n')
  })

  it('starts a new event for text typed at another position', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('de{ArrowLeft}{ArrowLeft}{ArrowLeft}x')
    await undo()
    expect(docToMarkdown(fixture.doc)).toBe('abcde\n')
  })

  it('separates the list marker from the text of the item', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('{Enter}- fg')
    expect(docToMarkdown(fixture.doc)).toBe('abc\n\n- fg\n')
    await undo()
    expect(docToMarkdown(fixture.doc)).toBe('abc\n\n-\n')
    await undo()
    expect(docToMarkdown(fixture.doc)).toBe('abc\n')
  })
})
