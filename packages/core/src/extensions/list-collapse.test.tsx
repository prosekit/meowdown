import '../testing/locator.ts'

import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Command, selectAll } from 'wordgard/command'
import { Leaf, type Plot } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

import { markdownToDoc } from '../wordgard/converters.ts'
import { listEditing, toggleListCollapsed } from '../wordgard/list.ts'
import { schema, documentSchema, ListItem, Paragraph } from '../wordgard/schema.ts'

const root = page.locate('wg-content')

function setupFold(source: string | Plot.Doc, selection = GardSelection.cursor(2)) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, listEditing],
    doc: typeof source === 'string' ? markdownToDoc(source) : source,
    selection,
  })
  editor.focus()
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

function isCollapsed(editor: Wordgard) {
  const item = editor.state.doc.content[0]
  if (!item.isPlot || !item.tag.is(ListItem)) throw new Error('Expected list item')
  return item.tag.param.collapsed
}

describe('toggleListCollapsed', () => {
  it('folds and unfolds a bullet that has children', () => {
    using fixture = setupFold('- parent\n  - child')
    const { editor } = fixture
    expect(!!toggleListCollapsed(editor, null)).toBe(true)
    Command.dispatch(editor, toggleListCollapsed)
    expect(isCollapsed(editor)).toBe(true)
    Command.dispatch(editor, toggleListCollapsed)
    expect(isCollapsed(editor)).toBe(false)
  })

  it('cannot fold a leaf bullet', () => {
    using fixture = setupFold('- leaf')
    expect(toggleListCollapsed(fixture.editor, null)).toBe(false)
  })

  it('does not fold a task', () => {
    using fixture = setupFold('- [ ] a\n  - b')
    expect(toggleListCollapsed(fixture.editor, null)).toBe(false)
  })
})

describe('bullet fold rendering', () => {
  it('hides descendants when collapsed and shows them when expanded', async () => {
    using fixture = setupFold('+ parent\n  - child')
    await expect.element(root.getByText('parent')).toBeVisible()
    await expect.element(root.getByText('child')).not.toBeVisible()
    Command.dispatch(fixture.editor, toggleListCollapsed)
    await expect.element(root.getByText('child')).toBeVisible()
  })

  it('folds when the bullet marker is clicked', async () => {
    using fixture = setupFold('- parent\n  - child')
    await expect.element(root.getByText('child')).toBeVisible()
    await userEvent.click(root.getByTestId('list-marker').first())
    expect(isCollapsed(fixture.editor)).toBe(true)
    await expect.element(root.getByText('child')).not.toBeVisible()
  })
})

function nestedDoc(collapsed: boolean, child: string) {
  const bullet = ListItem.of({ kind: 'bullet', checked: false, collapsed })
  const nested = ListItem.of({ kind: 'bullet', checked: false, collapsed: false })
  const paragraph = (text: string) => Paragraph.create([Leaf.text(text)])
  return documentSchema.doc([
    paragraph('alpha'),
    bullet.create([paragraph('folded parent'), nested.create([paragraph(child)])]),
    paragraph('beta'),
  ])
}

describe('deleting a selection that contains a folded bullet', () => {
  it('expands hidden content before deleting', async () => {
    const doc = nestedDoc(true, 'hidden child')
    const end = doc.content[0].length + doc.content[1].length - 3
    using fixture = setupFold(doc, GardSelection.range(end - 'child'.length, end))
    const { editor } = fixture
    expect(editor.state.selection.toSlice(doc).textContent()).toBe('child')
    await userEvent.keyboard('{Backspace}')
    expect(editor.state.doc.eq(nestedDoc(false, 'hidden child'))).toBe(true)
    await userEvent.keyboard('{Backspace}')
    expect(editor.state.doc.eq(nestedDoc(false, 'hidden '))).toBe(true)
  })

  it('deletes everything on the first Backspace in an AllSelection', async () => {
    using fixture = setupFold(nestedDoc(true, 'hidden child'), GardSelection.cursor(1))
    const { editor } = fixture
    Command.dispatch(editor, selectAll)
    await userEvent.keyboard('{Backspace}')
    expect(editor.state.doc.eq(markdownToDoc(''))).toBe(true)
  })
})
