import { isChromium, isFirefox } from '@meowdown/vitest/helpers'
import { isApple } from '@prosekit/core'
import { describe, expect, it } from 'vitest'
import { cdp, userEvent } from 'vitest/browser'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

function setupText(...paragraphs: string[]): Fixture {
  const fixture = setupFixture()
  const { n } = fixture
  fixture.set(n.doc(paragraphs.map((text) => n.paragraph(text))))
  fixture.view.focus()
  return fixture
}

describe.runIf(isApple)('Emacs keys', () => {
  it('Ctrl-a and Ctrl-e go to the edges of the paragraph', async () => {
    using fixture = setupText('one', 'tw<a>o')
    await userEvent.keyboard('{Control>}a{/Control}')
    expect(fixture.selectionSnapshot).toBe('\none\n┃two\n')
    await userEvent.keyboard('{Control>}e{/Control}')
    expect(fixture.selectionSnapshot).toBe('\none\ntwo┃\n')
  })

  // TODO: Firefox does not map Ctrl-h to a backward delete.
  it.skipIf(isFirefox())('Ctrl-h deletes backward and joins paragraphs', async () => {
    using fixture = setupText('one', 't<a>wo')
    await userEvent.keyboard('{Control>}h{/Control}')
    expect(fixture.selectionSnapshot).toBe('\none\n┃wo\n')
    await userEvent.keyboard('{Control>}h{/Control}')
    expect(fixture.selectionSnapshot).toBe('one┃wo')
  })

  // TODO: Firefox does not map Ctrl-d to a forward delete.
  it.skipIf(isFirefox())('Ctrl-d deletes forward and joins paragraphs', async () => {
    using fixture = setupText('on<a>e', 'two')
    await userEvent.keyboard('{Control>}d{/Control}')
    expect(fixture.selectionSnapshot).toBe('\non┃\ntwo\n')
    await userEvent.keyboard('{Control>}d{/Control}')
    expect(fixture.selectionSnapshot).toBe('on┃two')
  })
})

// A software keyboard edits with no usable `keydown`: only `beforeinput` names
// the edit.
describe.runIf(isChromium())('native editing commands without a key', () => {
  async function runEditingCommand(command: string): Promise<void> {
    await cdp().send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: 'Unidentified',
      windowsVirtualKeyCode: 229,
      commands: [command],
    })
    await cdp().send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Unidentified',
      windowsVirtualKeyCode: 229,
    })
  }

  it('deleteBackward deletes one character', async () => {
    using fixture = setupText('one<a>')
    await runEditingCommand('deleteBackward')
    await expect.poll(() => fixture.selectionSnapshot).toBe('on┃')
  })

  it('deleteBackward at a paragraph start joins the paragraphs', async () => {
    using fixture = setupText('one', '<a>two')
    await runEditingCommand('deleteBackward')
    await expect.poll(() => fixture.selectionSnapshot).toBe('one┃two')
  })

  it('insertNewline splits the paragraph', async () => {
    using fixture = setupText('one<a>two')
    await runEditingCommand('insertNewline')
    await expect.poll(() => docToMarkdown(fixture.doc)).toBe('one\n\ntwo\n')
  })
})
