import { isChromium } from '@meowdown/vitest/helpers'
import { NodeSelection, TextSelection } from '@prosekit/pm/state'
import { describe, expect, it } from 'vitest'
import { cdp, userEvent } from 'vitest/browser'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture } from '../testing/index.ts'

describe('input rule', () => {
  it('wraps a block into a circle checkbox task on `+ `', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>todo')))
    fixture.view.focus()
    await userEvent.keyboard('+ ')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
  })

  it('wraps a block into a plain bullet on `- ` (not a checkbox task)', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>todo')))
    fixture.view.focus()
    await userEvent.keyboard('- ')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - todo

      """
    `)
  })
})

describe('commands', () => {
  it('wrapInCircleTask makes a circle checkbox task', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('todo<a>')))
    fixture.editor.commands.wrapInCircleTask()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
  })

  it('wrapInSquareTask makes a square checkbox task', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('todo<a>')))
    fixture.editor.commands.wrapInSquareTask()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
  })

  it('converts a square checkbox task to a circle checkbox task, keeping checked', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', checked: true }, n.paragraph('done<a>'))))
    fixture.editor.commands.wrapInCircleTask()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [x] done

      """
    `)
  })

  it('converts a circle checkbox task back to a square checkbox task, keeping checked', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', marker: '+', checked: true }, n.paragraph('done<a>'))))
    fixture.editor.commands.wrapInSquareTask()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [x] done

      """
    `)
  })

  it('cycleCheckableList cycles plain content through square and circle tasks', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('todo<a>')))

    fixture.editor.commands.cycleCheckableList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
    fixture.editor.commands.cycleCheckableList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
    fixture.editor.commands.cycleCheckableList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
  })

  it('cycleCheckableList preserves checked state and task-marker casing', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'task', marker: '*', checked: true, taskMarker: 'X' },
          n.paragraph('done<a>'),
        ),
      ),
    )

    fixture.editor.commands.cycleCheckableList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [X] done

      """
    `)
    fixture.editor.commands.cycleCheckableList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [X] done

      """
    `)
  })

  it('cycleCheckableList clears latent checked state from non-task lists', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet', checked: true }, n.paragraph('todo<a>'))))

    fixture.editor.commands.cycleCheckableList()
    expect(fixture.doc.child(0).attrs).toMatchObject({
      kind: 'task',
      marker: null,
      checked: false,
    })
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
  })

  it('cycleCheckableList changes only the closest nested list', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'task', marker: '+', checked: false },
          n.paragraph('outer'),
          n.list({ kind: 'task', checked: false }, n.paragraph('inner<a>')),
        ),
      ),
    )

    fixture.editor.commands.cycleCheckableList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] outer
        + [ ] inner

      """
    `)
    fixture.editor.commands.cycleCheckableList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] outer
        - [ ] inner

      """
    `)
  })

  it('cycleBulletOrderedList cycles plain content through bullet, ordered, and text', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('todo<a>')))

    expect(docToMarkdown(fixture.doc).trim()).toMatchInlineSnapshot(`"todo"`)
    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc).trim()).toMatchInlineSnapshot(`"- todo"`)
    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc).trim()).toMatchInlineSnapshot(`"1. todo"`)
    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc).trim()).toMatchInlineSnapshot(`"todo"`)
    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc).trim()).toMatchInlineSnapshot(`"- todo"`)
  })

  it('cycleBulletOrderedList converts a task to a plain bullet first', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', marker: '+', checked: true }, n.paragraph('done<a>'))))

    fixture.editor.commands.cycleBulletOrderedList()

    expect(fixture.doc.child(0).attrs).toMatchObject({
      kind: 'bullet',
      checked: false,
    })
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - done

      """
    `)
  })

  it('cycleBulletOrderedList cycles the closest nested list through ordered, plain, and bullet', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'bullet' },
          n.paragraph('outer'),
          n.list({ kind: 'bullet' }, n.paragraph('inner<a>')),
        ),
      ),
    )

    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - outer
        1. inner

      """
    `)
    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - outer

        inner

      """
    `)
    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - outer
        - inner

      """
    `)
    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - outer
        1. inner

      """
    `)
  })

  it('cycleBulletOrderedList wraps a continuation paragraph into a bullet', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.paragraph('outer'), n.paragraph('inner<a>'))))

    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - outer
        - inner

      """
    `)
  })

  it('cycleBulletOrderedList cycles a node-selected list through ordered and plain', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.paragraph('todo'))))
    const { view } = fixture
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 0)))

    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      1. todo

      """
    `)
    fixture.editor.commands.cycleBulletOrderedList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      todo

      """
    `)
  })

  it('cycleCheckableList wraps a continuation paragraph into a square task', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'task', checked: false }, n.paragraph('outer'), n.paragraph('inner<a>')),
      ),
    )

    fixture.editor.commands.cycleCheckableList()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [ ] outer
        - [ ] inner

      """
    `)
  })

  it('indentList.canExec is false on a first list item', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'bullet' }, n.paragraph('first<a>')),
        n.list({ kind: 'bullet' }, n.paragraph('second')),
      ),
    )
    expect(fixture.editor.commands.indentList.canExec()).toBe(false)
    expect(fixture.editor.commands.dedentList.canExec()).toBe(true)
  })
})

describe('keymap', () => {
  const pressModEnter = () => userEvent.keyboard('{ControlOrMeta>}{Enter}{/ControlOrMeta}')
  const pressModShiftEnter = () => {
    return userEvent.keyboard('{ControlOrMeta>}{Shift>}{Enter}{/Shift}{/ControlOrMeta}')
  }

  it('Mod-Enter cycles a square checkbox task: unchecked -> checked -> bullet', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('todo<a>')))
    fixture.view.focus()

    await pressModEnter()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
    await pressModEnter()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [x] todo

      """
    `)
    await pressModEnter()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - todo

      """
    `)
  })

  it('Mod-Shift-Enter cycles a circle checkbox task: unchecked -> checked -> bullet', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('todo<a>')))
    fixture.view.focus()

    await pressModShiftEnter()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
    await pressModShiftEnter()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [x] todo

      """
    `)
    await pressModShiftEnter()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - todo

      """
    `)
  })

  it('Mod-Enter converts a circle checkbox task into a square checkbox task', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.list({ kind: 'task', marker: '+', checked: false }, n.paragraph('todo<a>'))),
    )
    fixture.view.focus()

    await pressModEnter()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
  })

  it('Mod-Shift-Enter converts a square checkbox task into a circle checkbox task', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', checked: false }, n.paragraph('todo<a>'))))
    fixture.view.focus()

    await pressModShiftEnter()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
  })

  it('Enter continues a circle checkbox task with another circle checkbox task', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.list({ kind: 'task', marker: '+', checked: false }, n.paragraph('todo<a>'))),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo
      + [ ] next

      """
    `)
  })

  it('Enter on a checked circle checkbox task continues with an unchecked one', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', marker: '+', checked: true }, n.paragraph('done<a>'))))
    fixture.view.focus()

    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [x] done
      + [ ] next

      """
    `)
  })

  it('Enter in the middle of a circle checkbox task keeps the circle on both halves', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.list({ kind: 'task', marker: '+', checked: false }, n.paragraph('to<a>do'))),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Enter}')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] to
      + [ ] do

      """
    `)
  })

  it('Enter at the start of a circle checkbox task inserts an empty circle task above', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.list({ kind: 'task', marker: '+', checked: false }, n.paragraph('<a>todo'))),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Enter}')
    expect(fixture.doc.childCount).toBe(2)
    expect(fixture.doc.child(0).attrs).toMatchObject({ kind: 'task', marker: '+' })
    expect(docToMarkdown(fixture.doc)).toContain('+ [ ] todo\n')
  })

  it('Enter continues a square checkbox task with a square checkbox task', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', checked: false }, n.paragraph('todo<a>'))))
    fixture.view.focus()

    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo
      - [ ] next

      """
    `)
  })

  it('Enter continues a `*` bullet with a `*` bullet', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet', marker: '*' }, n.paragraph('todo<a>'))))
    fixture.view.focus()

    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      * todo
      * next

      """
    `)
  })

  it('Enter on an empty circle checkbox task still unwraps it', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', marker: '+', checked: false }, n.paragraph('<a>'))))
    fixture.view.focus()

    await userEvent.keyboard('{Enter}')
    expect(fixture.doc.child(0).type.name).toMatchInlineSnapshot(`"paragraph"`)
  })

  it('Enter at the end of a collapsed bullet adds the next item below its hidden children', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'bullet', marker: '*', collapsed: true },
          n.paragraph('parent<a>'),
          n.list({ kind: 'bullet' }, n.paragraph('child')),
        ),
      ),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + parent
        - child
      * next

      """
    `)
  })

  it('Enter keeps the marker gap on the next item', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet', markerGap: 3 }, n.paragraph('todo<a>'))))
    fixture.view.focus()

    await userEvent.keyboard('{Enter}next')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      -   todo
      -   next

      """
    `)
  })

  // The physical digit keys, so the shifted character ('&', '*', '(' on a US
  // layout) exercises prosemirror-keymap's keyCode fallback.
  const pressModShiftDigit = (digit: 7 | 8 | 9) => {
    return userEvent.keyboard(`{ControlOrMeta>}{Shift>}[Digit${digit}]{/Shift}{/ControlOrMeta}`)
  }

  it('Mod-Shift-8 wraps a paragraph into a bullet and unwraps it again', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('todo<a>')))
    fixture.view.focus()

    await pressModShiftDigit(8)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - todo

      """
    `)
    await pressModShiftDigit(8)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      todo

      """
    `)
  })

  it('Mod-Shift-7 wraps a paragraph into an ordered list and unwraps it again', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('todo<a>')))
    fixture.view.focus()

    await pressModShiftDigit(7)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      1. todo

      """
    `)
    await pressModShiftDigit(7)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      todo

      """
    `)
  })

  it('Mod-Shift-9 wraps a paragraph into a square checkbox task and unwraps it again', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('todo<a>')))
    fixture.view.focus()

    await pressModShiftDigit(9)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [ ] todo

      """
    `)
    await pressModShiftDigit(9)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      todo

      """
    `)
  })

  it('Mod-Shift-7 converts a bullet into an ordered list in place', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.paragraph('todo<a>'))))
    fixture.view.focus()

    await pressModShiftDigit(7)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      1. todo

      """
    `)
  })

  it('Tab on a first circle checkbox task does nothing', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.list({ kind: 'task', marker: '+', checked: false }, n.paragraph('todo<a>'))),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Tab}')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] todo

      """
    `)
  })

  it('Tab on a second circle checkbox task nests it under the first', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'task', marker: '+', checked: false }, n.paragraph('first')),
        n.list({ kind: 'task', marker: '+', checked: false }, n.paragraph('second<a>')),
      ),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Tab}')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] first
        + [ ] second

      """
    `)
  })

  it('Shift-Tab moves a subtask and the next sibling up together', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const task = (text: string, ...rest: ReturnType<typeof n.list>[]) => {
      return n.list({ kind: 'task', marker: '+', checked: false }, n.paragraph(text), ...rest)
    }
    fixture.set(n.doc(task('a', task('b<a>', task('c')), task('d'))))
    fixture.view.focus()

    await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      + [ ] a
      + [ ] b
        + [ ] c
        + [ ] d

      """
    `)
  })
})

describe('selections that cross blocks', () => {
  it('Backspace on a selection from a list item to a paragraph deletes the text of both', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'bullet' }, n.paragraph('fi<a>rst')),
        n.paragraph('second'),
        n.paragraph('thi<b>rd'),
      ),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Backspace}')
    expect(docToMarkdown(fixture.doc)).toBe('- fird\n')
    expect(fixture.selectionSnapshot).toBe('fi┃rd')
  })

  it('Backspace on a selection across two items keeps the nested items of the last one', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'bullet' }, n.paragraph('o<a>ne')),
        n.list(
          { kind: 'bullet' },
          n.paragraph('t<b>wo'),
          n.list({ kind: 'bullet' }, n.paragraph('child')),
        ),
      ),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Backspace}')
    expect(docToMarkdown(fixture.doc)).toBe('- owo\n  - child\n')
  })

  it('Enter on a selection from a list item to a paragraph splits at the caret', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.list({ kind: 'bullet' }, n.paragraph('fi<a>rst')), n.paragraph('se<b>cond')),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Enter}')
    expect(docToMarkdown(fixture.doc)).toBe('- fi\n\n  cond\n')
    expect(fixture.selectionSnapshot).toBe('\nfi\n┃cond\n')
  })

  it('Tab keeps a backward selection backward', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'bullet' }, n.paragraph('one')),
        n.list({ kind: 'bullet' }, n.paragraph('t<a>w<b>o')),
      ),
    )
    fixture.view.focus()
    const { from, to } = fixture.state.selection
    fixture.view.dispatch(
      fixture.state.tr.setSelection(TextSelection.create(fixture.doc, to, from)),
    )

    await userEvent.keyboard('{Tab}')
    expect(docToMarkdown(fixture.doc)).toBe('- one\n  - two\n')
    const { anchor, head } = fixture.state.selection
    expect(anchor - head).toBe(1)
  })
})

describe('ordered list numbers', () => {
  // The numbers come from CSS counters, so read what the browser renders.
  async function getRenderedNumbers(): Promise<string[]> {
    const { frameTree } = await cdp().send('Page.getFrameTree')
    const frameId = frameTree.childFrames?.[0].frame.id
    const { nodes } = await cdp().send('Accessibility.getFullAXTree', { frameId })
    const names = nodes.map((node) =>
      node.role?.value === 'StaticText' ? String(node.name?.value) : '',
    )
    return names.filter((name) => /^\d+$/.test(name))
  }

  it.runIf(isChromium())('counts consecutive items', async () => {
    using fixture = setupFixture()
    fixture.set(
      markdownToDoc('1. one\n2. two\n\ntext\n\n5. five\n6. six', { nodes: fixture.editor.nodes }),
    )
    expect(await getRenderedNumbers()).toEqual(['1', '2', '5', '6'])
  })
})

describe('arrow keys around a collapsed item', () => {
  function setupCollapsed(first: string, last: string) {
    const fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'bullet', collapsed: true },
          n.paragraph(first),
          n.list({ kind: 'bullet' }, n.paragraph('hidden')),
        ),
        n.list({ kind: 'bullet' }, n.paragraph(last)),
      ),
    )
    fixture.view.focus()
    return fixture
  }

  it('ArrowRight at the end of a collapsed item skips the hidden item', async () => {
    using fixture = setupCollapsed('one<a>', 'two')
    await userEvent.keyboard('{ArrowRight}')
    expect(fixture.selectionSnapshot).toBe('\none\nhidden\n┃two\n')
  })

  it('ArrowLeft after a collapsed item skips the hidden item', async () => {
    using fixture = setupCollapsed('one', '<a>two')
    await userEvent.keyboard('{ArrowLeft}')
    expect(fixture.selectionSnapshot).toBe('\none┃\nhidden\ntwo\n')
  })

  it('ArrowDown from a collapsed item skips the hidden item', async () => {
    using fixture = setupCollapsed('one<a>', 'two')
    await userEvent.keyboard('{ArrowDown}')
    expect(fixture.selectionSnapshot).toBe('\none\nhidden\ntwo┃\n')
  })

  it('ArrowUp after a collapsed item skips the hidden item', async () => {
    using fixture = setupCollapsed('one', 'two<a>')
    await userEvent.keyboard('{ArrowUp}')
    expect(fixture.selectionSnapshot).toBe('\none┃\nhidden\ntwo\n')
  })
})
