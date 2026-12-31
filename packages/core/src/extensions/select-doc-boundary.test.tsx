import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'

import { setupFixture, type Fixture } from '../testing/index.ts'

import { updateEditorConfig } from './editor-config.ts'
import type { ExitBoundaryHandler } from './exit-boundary.ts'

function setup(): Fixture {
  return setupFixture({ extensionOptions: { markMode: 'hide' } })
}

function getHeadBlock(fixture: Fixture): { text: string; offset: number } {
  const { head } = fixture.state.sel
  return { text: head.parent.node.textContent(), offset: head.pos - head.parent.start }
}

describe('Mod-ArrowUp / Mod-ArrowDown', () => {
  it('moves the caret to the document start when the document begins with a task list', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'task', checked: false }, n.paragraph('todo one')),
        n.list({ kind: 'task', checked: false }, n.paragraph('todo two')),
        n.paragraph('tail<a>'),
      ),
    )
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{ArrowUp}{/ControlOrMeta}')
    const selection = fixture.state.selection
    expect(selection.empty).toBe(true)
    expect(getHeadBlock(fixture).text).toBe('todo one')
    expect(getHeadBlock(fixture).offset).toBe(0)
  })

  it('moves the caret to the document start when the document begins with a bullet list', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'bullet' }, n.paragraph('bullet one')),
        n.paragraph('middle'),
        n.paragraph('tail<a>'),
      ),
    )
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{ArrowUp}{/ControlOrMeta}')
    const selection = fixture.state.selection
    expect(selection.empty).toBe(true)
    expect(getHeadBlock(fixture).text).toBe('bullet one')
    expect(getHeadBlock(fixture).offset).toBe(0)
  })

  it('moves the caret to the document start in a plain paragraph document, even right after focus', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('alpha'), n.paragraph('beta<a>')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{ArrowUp}{/ControlOrMeta}')
    const selection = fixture.state.selection
    expect(selection.empty).toBe(true)
    expect(selection.head).toBe(1)
  })

  it('rests before a hidden run when the document starts with one', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('**bold** first'), n.paragraph('tail<a>')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{ArrowUp}{/ControlOrMeta}')
    const selection = fixture.state.selection
    expect(selection.empty).toBe(true)
    expect(selection.head).toBe(1)
  })

  it('moves the caret to the document end when the document ends with a task list', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.paragraph('<a>alpha'),
        n.list({ kind: 'task', checked: false }, n.paragraph('todo one')),
        n.list({ kind: 'task', checked: false }, n.paragraph('todo two')),
      ),
    )
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{ArrowDown}{/ControlOrMeta}')
    const selection = fixture.state.selection
    expect(selection.empty).toBe(true)
    expect(getHeadBlock(fixture).text).toBe('todo two')
    expect(getHeadBlock(fixture).offset).toBe('todo two'.length)
  })

  it('extends the selection to the document start on Mod-Shift-ArrowUp', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('alpha'), n.paragraph('beta<a>')))
    fixture.view.focus()
    const anchor = fixture.state.selection.anchor
    await userEvent.keyboard('{Shift>}{ControlOrMeta>}{ArrowUp}{/ControlOrMeta}{/Shift}')
    const selection = fixture.state.selection
    expect(selection.anchor).toBe(anchor)
    expect(selection.head).toBe(1)
  })

  it('extends the selection to the document end on Mod-Shift-ArrowDown', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>alpha'), n.paragraph('beta')))
    fixture.view.focus()
    const anchor = fixture.state.selection.anchor
    await userEvent.keyboard('{Shift>}{ControlOrMeta>}{ArrowDown}{/ControlOrMeta}{/Shift}')
    const selection = fixture.state.selection
    expect(selection.anchor).toBe(anchor)
    expect(selection.head).toBe(fixture.doc.contentLength - 1)
  })

  it('does not fire the exit-boundary handler from the document start', async () => {
    const onExitBoundary = vi.fn<ExitBoundaryHandler>()
    using fixture = setup()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>alpha'), n.paragraph('beta')))
    updateEditorConfig(fixture.editor, { onExitBoundary })
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{ArrowUp}{/ControlOrMeta}')
    expect(onExitBoundary).not.toHaveBeenCalled()
    expect(fixture.state.selection.head).toBe(1)
  })
})

describe('a table or a code block at the document edge', () => {
  it('Mod-ArrowDown goes to the last cell of a trailing table', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.paragraph('<a>x'),
        n.table(n.tableRow(n.tableHeaderCell('a'), n.tableHeaderCell('b'))),
      ),
    )
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{ArrowDown}{/ControlOrMeta}')
    await userEvent.keyboard('q')
    expect(getHeadBlock(fixture)).toEqual({ text: 'bq', offset: 2 })
  })

  it('Mod-ArrowUp goes to the first cell of a leading table', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.table(n.tableRow(n.tableHeaderCell('a'), n.tableHeaderCell('b'))),
        n.paragraph('x<a>'),
      ),
    )
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{ArrowUp}{/ControlOrMeta}')
    await userEvent.keyboard('q')
    expect(getHeadBlock(fixture)).toEqual({ text: 'qa', offset: 1 })
  })

  it('Mod-ArrowDown goes to the end of the code in a trailing code block', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>x'), n.codeBlock('cd')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{ArrowDown}{/ControlOrMeta}')
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard('q')
    expect(fixture.doc.eq(n.doc(n.paragraph('x'), n.codeBlock('cd\nq')))).toBe(true)
  })

  it('Mod-ArrowDown then two Mod-a selects the whole document from a trailing code block', async () => {
    using fixture = setup()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>x'), n.codeBlock('cd')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{ArrowDown}{/ControlOrMeta}')
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}')
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}')
    await userEvent.keyboard('Z')
    expect(fixture.doc.textContent()).toBe('Z')
  })
})
