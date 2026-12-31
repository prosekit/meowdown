import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'

import { setupCodeEditor } from '../wordgard/code-fixture.ts'
import { markdownToDoc } from '../wordgard/converters.ts'

function setupEditor(value: string) {
  const anchor = value.indexOf('<a>')
  const text = value.replace('<a>', '')
  const head = text.indexOf('<b>')
  return setupCodeEditor(
    '~~~\n' + text.replace('<b>', '') + '\n~~~',
    anchor,
    head < 0 ? anchor : head,
  )
}
async function pressTab(): Promise<void> {
  await userEvent.keyboard('{Tab}')
}

async function pressShiftTab(): Promise<void> {
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
}

describe('Tab in a code block', () => {
  it('inserts a tab at the caret', async () => {
    using fixture = setupEditor('ab<a>cd')
    await pressTab()
    expect(fixture.doc.textContent()).toBe('ab\tcd')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent()).toBe('ab\tXcd')
  })

  it('indents every selected line', async () => {
    using fixture = setupEditor('one\nt<a>wo\nthr<b>ee\nfour')
    await pressTab()
    expect(fixture.doc.textContent()).toBe('one\n\ttwo\n\tthree\nfour')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent()).toBe('one\n\ttXee\nfour')
  })

  it('leaves a line alone when the selection ends at its start', async () => {
    using fixture = setupEditor('<a>one\n<b>two')
    await pressTab()
    expect(fixture.doc.textContent()).toBe('\tone\ntwo')
  })

  it('skips empty lines inside the selection', async () => {
    using fixture = setupEditor('<a>one\n\ntw<b>o')
    await pressTab()
    expect(fixture.doc.textContent()).toBe('\tone\n\n\ttwo')
  })

  it('inserts a tab instead of nesting the list item around the code block', async () => {
    const source = '- first\n- second\n\n  ~~~\n  code\n  ~~~'
    using fixture = setupCodeEditor(source, 4)
    await pressTab()
    expect(fixture.doc.eq(markdownToDoc(source.replace('code', 'code\t')))).toBe(true)
  })
})

describe('Shift-Tab in a code block', () => {
  it('removes a tab from the caret line', async () => {
    using fixture = setupEditor('one\n\ttw<a>o')
    await pressShiftTab()
    expect(fixture.doc.textContent()).toBe('one\ntwo')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent()).toBe('one\ntwXo')
  })

  it('removes up to four leading spaces', async () => {
    using fixture = setupEditor('      one<a>')
    await pressShiftTab()
    expect(fixture.doc.textContent()).toBe('  one')
  })

  it('dedents every selected line', async () => {
    using fixture = setupEditor('\t<a>one\n  two\nthr<b>ee')
    await pressShiftTab()
    expect(fixture.doc.textContent()).toBe('one\ntwo\nthree')
    await userEvent.keyboard('X')
    expect(fixture.doc.textContent()).toBe('Xee')
  })

  it('leaves a line alone when the selection ends at its start', async () => {
    using fixture = setupEditor('\t<a>one\n<b>\ttwo')
    await pressShiftTab()
    expect(fixture.doc.textContent()).toBe('one\n\ttwo')
  })

  it('leaves the next line alone when the caret is on an empty first line', async () => {
    using fixture = setupEditor('<a>\n\ttwo')
    await pressShiftTab()
    expect(fixture.doc.textContent()).toBe('\n\ttwo')
  })

  it('removes a tab instead of lifting the list item around the code block', async () => {
    const source = '- first\n  - second\n\n    ~~~\n    \tcode\n    ~~~'
    using fixture = setupCodeEditor(source, 5)
    await pressShiftTab()
    expect(fixture.doc.eq(markdownToDoc(source.replace('\tcode', 'code')))).toBe(true)
  })
})
