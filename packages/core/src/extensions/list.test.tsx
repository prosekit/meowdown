import '../testing/locator.ts'

import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { Leaf, type Plot } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

import { docToMarkdown, markdownToDoc } from '../wordgard/converters.ts'
import {
  listEditing,
  cycleBulletOrderedList,
  cycleCheckableList,
  wrapInCircleTask,
  wrapInSquareTask,
  dedentList,
  indentList,
} from '../wordgard/list.ts'
import { schema, ListItem, Paragraph, documentSchema } from '../wordgard/schema.ts'

function setupList(source: string | Plot.Doc, anchor?: number | 'node') {
  const doc = typeof source === 'string' ? markdownToDoc(source) : source
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, listEditing],
    doc,
    selection:
      anchor === 'node'
        ? GardSelection.node(0, doc.content[0])
        : anchor == null
          ? (context) => GardSelection.atEnd(context)
          : GardSelection.cursor(anchor),
  })
  editor.focus()
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

function firstList(editor: Wordgard) {
  const first = editor.state.doc.content[0]
  if (!first.isPlot || !first.tag.is(ListItem)) throw new Error('Expected a list item')
  return first.tag.param
}

describe('input rule', () => {
  it('wraps a block into a circle checkbox task on `+ `', async () => {
    using fixture = setupList('todo', 1)
    const { editor } = fixture
    await userEvent.keyboard('+ ')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
  })

  it('wraps a block into a plain bullet on `- ` (not a checkbox task)', async () => {
    using fixture = setupList('todo', 1)
    const { editor } = fixture
    await userEvent.keyboard('- ')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - todo

      """
    `)
  })
})

describe('commands', () => {
  it('wrapInCircleTask makes a circle checkbox task', () => {
    using fixture = setupList('todo')
    const { editor } = fixture
    Command.dispatch(editor, wrapInCircleTask)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
  })

  it('wrapInSquareTask makes a square checkbox task', () => {
    using fixture = setupList('todo')
    const { editor } = fixture
    Command.dispatch(editor, wrapInSquareTask)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
  })

  it('converts a square checkbox task to a circle checkbox task, keeping checked', () => {
    using fixture = setupList('- [x] done')
    const { editor } = fixture
    Command.dispatch(editor, wrapInCircleTask)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [x] done

      """
    `)
  })

  it('converts a circle checkbox task back to a square checkbox task, keeping checked', () => {
    using fixture = setupList('+ [x] done')
    const { editor } = fixture
    Command.dispatch(editor, wrapInSquareTask)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [x] done

      """
    `)
  })

  it('cycleCheckableList cycles plain content through square and circle tasks', () => {
    using fixture = setupList('todo')
    const { editor } = fixture
    Command.dispatch(editor, cycleCheckableList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
    Command.dispatch(editor, cycleCheckableList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
    Command.dispatch(editor, cycleCheckableList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
  })

  it('cycleCheckableList preserves checked state and task-marker casing', () => {
    using fixture = setupList('* [X] done')
    const { editor } = fixture
    Command.dispatch(editor, cycleCheckableList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [X] done

      """
    `)
    Command.dispatch(editor, cycleCheckableList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [X] done

      """
    `)
  })

  it('cycleCheckableList clears latent checked state from non-task lists', () => {
    using fixture = setupList(
      documentSchema.doc([
        ListItem.of({ kind: 'bullet', checked: true, collapsed: false }).create([
          Paragraph.create([Leaf.text('todo')]),
        ]),
      ]),
    )
    const { editor } = fixture
    Command.dispatch(editor, cycleCheckableList)
    expect(firstList(editor)).toMatchObject({
      kind: 'task',
      marker: '-',
      checked: false,
    })
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
  })

  it('cycleCheckableList changes only the closest nested list', () => {
    using fixture = setupList('+ [ ] outer\n  - [ ] inner')
    const { editor } = fixture
    Command.dispatch(editor, cycleCheckableList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] outer
        + [ ] inner

      """
    `)
    Command.dispatch(editor, cycleCheckableList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] outer
        - [ ] inner

      """
    `)
  })

  it('cycleBulletOrderedList cycles plain content through bullet, ordered, and text', () => {
    using fixture = setupList('todo')
    const { editor } = fixture
    expect(docToMarkdown(editor.state.doc).trim()).toMatchInlineSnapshot(`"todo"`)
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc).trim()).toMatchInlineSnapshot(`"- todo"`)
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc).trim()).toMatchInlineSnapshot(`"1. todo"`)
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc).trim()).toMatchInlineSnapshot(`"todo"`)
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc).trim()).toMatchInlineSnapshot(`"- todo"`)
  })

  it('cycleBulletOrderedList converts a task to a plain bullet first', () => {
    using fixture = setupList('+ [x] done')
    const { editor } = fixture
    Command.dispatch(editor, cycleBulletOrderedList)

    expect(firstList(editor)).toMatchObject({
      kind: 'bullet',
      checked: false,
    })
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - done

      """
    `)
  })

  it('cycleBulletOrderedList cycles the closest nested list through ordered, plain, and bullet', () => {
    using fixture = setupList('- outer\n  - inner')
    const { editor } = fixture
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - outer
        1. inner

      """
    `)
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - outer

        inner

      """
    `)
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - outer
        - inner

      """
    `)
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - outer
        1. inner

      """
    `)
  })

  it('cycleBulletOrderedList wraps a continuation paragraph into a bullet', () => {
    using fixture = setupList('- outer\n\n  inner')
    const { editor } = fixture
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - outer
        - inner

      """
    `)
  })

  it('cycleBulletOrderedList cycles a node-selected list through ordered and plain', () => {
    using fixture = setupList('- todo', 'node')
    const { editor } = fixture
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      1. todo

      """
    `)
    Command.dispatch(editor, cycleBulletOrderedList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      todo

      """
    `)
  })

  it('cycleCheckableList wraps a continuation paragraph into a square task', () => {
    using fixture = setupList('- [ ] outer\n\n  inner')
    const { editor } = fixture
    Command.dispatch(editor, cycleCheckableList)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] outer
        - [ ] inner

      """
    `)
  })

  it('indentList.canExec is false on a first list item', () => {
    using fixture = setupList('- first\n- second', 7)
    const { editor } = fixture
    expect(!!indentList(editor, null)).toBe(false)
    expect(!!dedentList(editor, null)).toBe(true)
  })
})

describe('keymap', () => {
  const pressModEnter = () => userEvent.keyboard('{ControlOrMeta>}{Enter}{/ControlOrMeta}')
  const pressModShiftEnter = () => {
    return userEvent.keyboard('{ControlOrMeta>}{Shift>}{Enter}{/Shift}{/ControlOrMeta}')
  }

  it('Mod-Enter cycles a square checkbox task: unchecked -> checked -> bullet', async () => {
    using fixture = setupList('todo')
    const { editor } = fixture
    await pressModEnter()
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
    await pressModEnter()
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [x] todo

      """
    `)
    await pressModEnter()
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - todo

      """
    `)
  })

  it('Mod-Shift-Enter cycles a circle checkbox task: unchecked -> checked -> bullet', async () => {
    using fixture = setupList('todo')
    const { editor } = fixture
    await pressModShiftEnter()
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
    await pressModShiftEnter()
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [x] todo

      """
    `)
    await pressModShiftEnter()
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - todo

      """
    `)
  })

  it('Mod-Enter converts a circle checkbox task into a square checkbox task', async () => {
    using fixture = setupList('+ [ ] todo')
    const { editor } = fixture
    await pressModEnter()
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
  })

  it('Mod-Shift-Enter converts a square checkbox task into a circle checkbox task', async () => {
    using fixture = setupList('- [ ] todo')
    const { editor } = fixture
    await pressModShiftEnter()
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
  })

  it('Enter continues a circle checkbox task with another circle checkbox task', async () => {
    using fixture = setupList('+ [ ] todo')
    const { editor } = fixture
    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo
      + [ ] next

      """
    `)
  })

  it('Enter on a checked circle checkbox task continues with an unchecked one', async () => {
    using fixture = setupList('+ [x] done')
    const { editor } = fixture
    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [x] done
      + [ ] next

      """
    `)
  })

  it('Enter in the middle of a circle checkbox task keeps the circle on both halves', async () => {
    using fixture = setupList('+ [ ] todo', 4)
    const { editor } = fixture
    await userEvent.keyboard('{Enter}')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] to
      + [ ] do

      """
    `)
  })

  it('Enter at the start of a circle checkbox task inserts an empty circle task above', async () => {
    using fixture = setupList('+ [ ] todo', 2)
    const { editor } = fixture
    await userEvent.keyboard('{Enter}')
    expect(editor.state.doc.content.length).toBe(2)
    expect(firstList(editor)).toMatchObject({ kind: 'task', marker: '+' })
    expect(docToMarkdown(editor.state.doc)).toContain('+ [ ] todo\n')
  })

  it('Enter continues a square checkbox task with a square checkbox task', async () => {
    using fixture = setupList('- [ ] todo')
    const { editor } = fixture
    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo
      - [ ] next

      """
    `)
  })

  it('Enter continues a `*` bullet with a `*` bullet', async () => {
    using fixture = setupList('* todo')
    const { editor } = fixture
    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      * todo
      * next

      """
    `)
  })

  it('Enter on an empty circle checkbox task still unwraps it', async () => {
    using fixture = setupList('+ [ ] ', 2)
    const { editor } = fixture
    await userEvent.keyboard('{Enter}')
    expect(editor.state.doc.content[0].type).toBe(Paragraph.type)
  })

  it('Enter at the end of a collapsed bullet adds the next item below its hidden children', async () => {
    using fixture = setupList(
      documentSchema.doc([
        ListItem.of({ kind: 'bullet', checked: false, collapsed: true, marker: '*' }).create([
          Paragraph.create([Leaf.text('parent')]),
          ...markdownToDoc('- child').content,
        ]),
      ]),
      8,
    )
    const { editor } = fixture
    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + parent
        - child
      * next

      """
    `)
  })

  it('Enter keeps the marker gap on the next item', async () => {
    using fixture = setupList('-   todo')
    const { editor } = fixture
    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      -   todo
      -   next

      """
    `)
  })

  const pressModShiftDigit = (digit: 7 | 8 | 9) => {
    return userEvent.keyboard(`{ControlOrMeta>}{Shift>}[Digit${digit}]{/Shift}{/ControlOrMeta}`)
  }

  it('Mod-Shift-8 wraps a paragraph into a bullet and unwraps it again', async () => {
    using fixture = setupList('todo')
    const { editor } = fixture
    await pressModShiftDigit(8)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - todo

      """
    `)
    await pressModShiftDigit(8)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      todo

      """
    `)
  })

  it('Mod-Shift-7 wraps a paragraph into an ordered list and unwraps it again', async () => {
    using fixture = setupList('todo')
    const { editor } = fixture
    await pressModShiftDigit(7)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      1. todo

      """
    `)
    await pressModShiftDigit(7)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      todo

      """
    `)
  })

  it('Mod-Shift-9 wraps a paragraph into a square checkbox task and unwraps it again', async () => {
    using fixture = setupList('todo')
    const { editor } = fixture
    await pressModShiftDigit(9)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
    await pressModShiftDigit(9)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      todo

      """
    `)
  })

  it('Mod-Shift-7 converts a bullet into an ordered list in place', async () => {
    using fixture = setupList('- todo')
    const { editor } = fixture
    await pressModShiftDigit(7)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      1. todo

      """
    `)
  })

  it('Tab on a first circle checkbox task does nothing', async () => {
    using fixture = setupList('+ [ ] todo')
    const { editor } = fixture
    await userEvent.keyboard('{Tab}')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
  })

  it('Tab on a second circle checkbox task nests it under the first', async () => {
    using fixture = setupList('+ [ ] first\n+ [ ] second')
    const { editor } = fixture
    await userEvent.keyboard('{Tab}')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] first
        + [ ] second

      """
    `)
  })

  it('Shift-Tab moves a subtask and the next sibling up together', async () => {
    using fixture = setupList('+ [ ] a\n  + [ ] b\n    + [ ] c\n  + [ ] d', 7)
    const { editor } = fixture
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      + [ ] a
      + [ ] b
        + [ ] c
        + [ ] d

      """
    `)
  })
})
