import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'

import { setupFixture } from '../testing/index.ts'

function setupEditor() {
  const fixture = setupFixture()
  fixture.view.focus()
  return fixture
}

async function pressShiftTab(): Promise<void> {
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
}

describe('Tab in a code block', () => {
  it('inserts a tab at the caret', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('ab<a>cd')))
    await userEvent.keyboard('{Tab}')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent).toBe('ab\tXcd')
  })

  it('indents every selected line', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('one\nt<a>wo\nthr<b>ee\nfour')))
    await userEvent.keyboard('{Tab}')
    expect(fixture.doc.textContent).toBe('one\n\ttwo\n\tthree\nfour')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent).toBe('one\n\ttXee\nfour')
  })

  it('leaves a line alone when the selection ends at its start', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('<a>one\n<b>two')))
    await userEvent.keyboard('{Tab}')
    expect(fixture.doc.textContent).toBe('\tone\ntwo')
  })

  it('skips empty lines inside the selection', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('<a>one\n\ntw<b>o')))
    await userEvent.keyboard('{Tab}')
    expect(fixture.doc.textContent).toBe('\tone\n\n\ttwo')
  })

  it('keeps the document when the selection leaves the code block', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('co<a>de'), n.paragraph('te<b>xt')))
    const before = fixture.doc
    await userEvent.keyboard('{Tab}')
    expect(fixture.doc.eq(before)).toBe(true)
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
    await userEvent.keyboard('{Tab}')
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
  it('removes a leading tab from the caret line', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('one\n\ttw<a>o')))
    await pressShiftTab()
    expect(fixture.doc.textContent).toBe('one\ntwo')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent).toBe('one\ntwXo')
  })

  it('removes up to four leading spaces', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('      one<a>')))
    await pressShiftTab()
    expect(fixture.doc.textContent).toBe('  one')
  })

  it('removes one level from every selected line', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('\t<a>one\n  two\nthr<b>ee')))
    await pressShiftTab()
    expect(fixture.doc.textContent).toBe('one\ntwo\nthree')
  })

  it('leaves a line alone when the selection ends at its start', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('\t<a>one\n<b>\ttwo')))
    await pressShiftTab()
    expect(fixture.doc.textContent).toBe('one\n\ttwo')
  })

  it('leaves the next line alone when the caret is on an empty first line', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('<a>\n\ttwo')))
    await pressShiftTab()
    expect(fixture.doc.textContent).toBe('\n\ttwo')
  })

  it('keeps the caret when the line has no indentation', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('on<a>e')))
    await pressShiftTab()
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent).toBe('onXe')
  })

  it('keeps the list item around the code block at its level', async () => {
    using fixture = setupEditor()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'bullet' },
          n.paragraph('first'),
          n.list({ kind: 'bullet' }, n.paragraph('second'), n.codeBlock('code<a>')),
        ),
      ),
    )
    const before = fixture.doc
    await pressShiftTab()
    expect(fixture.doc.eq(before)).toBe(true)
  })
})
