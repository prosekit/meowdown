import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'

import { setupFixture } from '../testing/index.ts'

function setupEditor() {
  const fixture = setupFixture()
  fixture.view.focus()
  return fixture
}

async function pressTab(): Promise<void> {
  await userEvent.keyboard('{Tab}')
}

async function pressShiftTab(): Promise<void> {
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
}

describe('Tab in a code block', () => {
  it('inserts a tab at the caret', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('ab<a>cd')))
    await pressTab()
    expect(fixture.doc.textContent()).toBe('ab\tcd')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent()).toBe('ab\tXcd')
  })

  it('undoes the indentation of every selected line in one step', async () => {
    using fixture = setupEditor()
    const { editor, n } = fixture
    fixture.set(n.doc(n.codeBlock('o<a>ne\ntw<b>o')))
    await pressTab()
    expect(fixture.doc.textContent()).toBe('\tone\n\ttwo')
    editor.commands.undo()
    expect(fixture.doc.textContent()).toBe('one\ntwo')
    expect(fixture.selectionSnapshot).toBe('\no❰ne\ntw❱o\n')
  })

  it('indents every selected line', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('one\nt<a>wo\nthr<b>ee\nfour')))
    await pressTab()
    expect(fixture.doc.textContent()).toBe('one\n\ttwo\n\tthree\nfour')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent()).toBe('one\n\ttXee\nfour')
  })

  it('leaves a line alone when the selection ends at its start', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('<a>one\n<b>two')))
    await pressTab()
    expect(fixture.doc.textContent()).toBe('\tone\ntwo')
  })

  it('skips empty lines inside the selection', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('<a>one\n\ntw<b>o')))
    await pressTab()
    expect(fixture.doc.textContent()).toBe('\tone\n\n\ttwo')
  })

  it('inserts a tab instead of nesting the list item around the code block', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'bullet' }, n.paragraph('first')),
        n.list({ kind: 'bullet' }, n.paragraph('second'), n.codeBlock('code<a>')),
      ),
    )
    await pressTab()
    expect(
      fixture.doc.eq(
        n.doc(
          n.list({ kind: 'bullet' }, n.paragraph('first')),
          n.list({ kind: 'bullet' }, n.paragraph('second'), n.codeBlock('code\t')),
        ),
      ),
    ).toBe(true)
  })
})

describe('Shift-Tab in a code block', () => {
  it('removes a tab from the caret line', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('one\n\ttw<a>o')))
    await pressShiftTab()
    expect(fixture.doc.textContent()).toBe('one\ntwo')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent()).toBe('one\ntwXo')
  })

  it('removes up to four leading spaces', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('      one<a>')))
    await pressShiftTab()
    expect(fixture.doc.textContent()).toBe('  one')
  })

  it('dedents every selected line', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('\t<a>one\n  two\nthr<b>ee')))
    await pressShiftTab()
    expect(fixture.doc.textContent()).toBe('one\ntwo\nthree')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent()).toBe('Xee')
  })

  it('leaves a line alone when the selection ends at its start', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('\t<a>one\n<b>\ttwo')))
    await pressShiftTab()
    expect(fixture.doc.textContent()).toBe('one\n\ttwo')
  })

  it('leaves the next line alone when the caret is on an empty first line', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('<a>\n\ttwo')))
    await pressShiftTab()
    expect(fixture.doc.textContent()).toBe('\n\ttwo')
  })

  it('removes a tab instead of lifting the list item around the code block', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'bullet' },
          n.paragraph('first'),
          n.list({ kind: 'bullet' }, n.paragraph('second'), n.codeBlock('\tcode<a>')),
        ),
      ),
    )
    await pressShiftTab()
    expect(
      fixture.doc.eq(
        n.doc(
          n.list(
            { kind: 'bullet' },
            n.paragraph('first'),
            n.list({ kind: 'bullet' }, n.paragraph('second'), n.codeBlock('code')),
          ),
        ),
      ),
    ).toBe(true)
  })
})
