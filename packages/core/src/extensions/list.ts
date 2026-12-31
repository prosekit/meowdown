import { Command, deleteUnit, enter, splitTextblock } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'
import { GardSelection } from 'wordgard/state'

import { toWordgardCommand, type CommandCreator, type EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'
import { isMobile } from '../utils/is-mobile.ts'

import {
  defineCollapsedSelectionGuard,
  isCollapsibleBullet,
  toggleCollapsed,
} from './list-collapse.ts'
import {
  backspaceInList,
  deleteInList,
  enterInList,
  insertList,
  moveList,
  splitList,
  toggleList,
  unwrapList,
  wrapInList,
} from './list-commands.ts'
import { defineListDOM } from './list-dom.ts'
import { dedentList, indentList } from './list-indent.ts'
import { defineListInputRules } from './list-input-rules.ts'
import { getListAttrs, isListNode } from './list-transform.ts'
import type { MeowdownListAttrs } from './node-attrs.ts'
import { Heading, Paragraph } from './schema.ts'

export type { ListMarker, MeowdownListAttrs } from './node-attrs.ts'

/**
 * Circle checkbox task: a `task` list item with a `+` marker.
 */
function wrapInCircleTask(): EditorCommand {
  return wrapInList({ kind: 'task', marker: '+' })
}

/**
 * Square checkbox task: a `task` list item with the canonical `-` marker.
 */
function wrapInSquareTask(): EditorCommand {
  return wrapInList({ kind: 'task', marker: null })
}

/**
 * The attributes of the list item whose own content holds the selection, if
 * any. A continuation block deeper inside an item (a paragraph after the
 * item's first block) is not the item's content, so it reports no list: the
 * cycle commands then wrap it into a new nested list instead of reading the
 * ancestor's kind.
 */
function getListAttrsAtSelection(state: GardState): MeowdownListAttrs | undefined {
  const { selection, sel } = state
  if (selection instanceof GardSelection.Node && isListNode(selection.node)) {
    return getListAttrs(selection.node)
  }
  let index = sel.from.index
  for (let plot = sel.from.parent; plot.parent; plot = plot.parent) {
    if (isListNode(plot.node)) return index === 0 ? getListAttrs(plot.node) : undefined
    index = plot.index
  }
  return undefined
}

/**
 * Cycle the selected block between square and circle checkbox tasks.
 *
 * - A square task becomes a circle task, keeping its checked state;
 * - A circle task becomes a square task, keeping its checked state;
 * - Other content becomes an unchecked square task.
 */
function cycleCheckableList(): EditorCommand {
  return (state, dispatch, view) => {
    const attrs = getListAttrsAtSelection(state)
    const command =
      attrs?.kind !== 'task'
        ? wrapInList({ kind: 'task', marker: null, checked: false })
        : attrs.marker === '+'
          ? wrapInSquareTask()
          : wrapInCircleTask()
    return command(state, dispatch, view)
  }
}

/**
 * Cycle the selected block between a bullet list, an ordered list, and no list.
 *
 * - A bullet list becomes an ordered list;
 * - An ordered list unwraps;
 * - Other content, including a task, becomes a bullet list.
 */
function cycleBulletOrderedList(): EditorCommand {
  return (state, dispatch, view) => {
    const attrs = getListAttrsAtSelection(state)
    const isBulletOrOrdered = attrs?.kind === 'bullet' || attrs?.kind === 'ordered'
    // Not `toggleList` for other content: its unwrap branch would lift the whole
    // enclosing item when a continuation block sits inside a same-kind list.
    const command = isBulletOrOrdered
      ? toggleList({ kind: 'ordered', marker: null, checked: false, collapsed: false })
      : wrapInList({ kind: 'bullet', marker: null, checked: false, collapsed: false })
    return command(state, dispatch, view)
  }
}

function toggleListCollapsed(): EditorCommand {
  return toggleCollapsed({ isToggleable: isCollapsibleBullet })
}

/**
 * Cycle the block under the cursor through the square checkbox task states:
 * anything else -> unchecked square -> checked square -> bullet. (Mod-Enter)
 */
function rotateSquareTask(): EditorCommand {
  return (state, dispatch, view) => {
    const attrs = getListAttrsAtSelection(state)
    const isSquare = attrs?.kind === 'task' && attrs.marker !== '+'
    let next: MeowdownListAttrs
    if (isSquare && !attrs?.checked) {
      next = { kind: 'task', marker: attrs?.marker ?? null, checked: true }
    } else if (isSquare && attrs?.checked) {
      next = { kind: 'bullet', marker: null, checked: false }
    } else {
      next = { kind: 'task', marker: null, checked: false }
    }
    return wrapInList(next)(state, dispatch, view)
  }
}

/**
 * Cycle the block under the cursor through the circle checkbox task states:
 * anything else -> unchecked circle -> checked circle -> bullet. (Mod-Shift-Enter)
 */
function rotateCircleTask(): EditorCommand {
  return (state, dispatch, view) => {
    const attrs = getListAttrsAtSelection(state)
    const isCircle = attrs?.kind === 'task' && attrs.marker === '+'
    let next: MeowdownListAttrs
    if (isCircle && !attrs?.checked) {
      next = { kind: 'task', marker: '+', checked: true }
    } else if (isCircle && attrs?.checked) {
      next = { kind: 'bullet', marker: null, checked: false }
    } else {
      next = { kind: 'task', marker: '+', checked: false }
    }
    return wrapInList(next)(state, dispatch, view)
  }
}

export const listCommands = {
  cycleCheckableList,
  cycleBulletOrderedList,
  wrapInCircleTask,
  wrapInSquareTask,
  toggleListCollapsed,
  toggleCollapsed,
  indentList,
  dedentList,
  splitList,
  moveList,
  unwrapList,
  toggleList,
  wrapInList,
  insertList,
} satisfies Record<string, CommandCreator>

function isCaretAtHeadingStart(state: GardState): boolean {
  const { parent, pos } = state.sel.head
  return state.selection.isCursor && parent.type === Heading && parent.start === pos
}

function whenEditable(command: EditorCommand): EditorCommand {
  return (state, dispatch, view) => !state.readOnly && command(state, dispatch, view)
}

function defineListKeymap(): GardState.Extension {
  const bindings: Record<string, EditorCommand> = {
    Tab: indentList(),
    'Shift-Tab': dedentList(),
    'Mod-]': indentList(),
    'Mod-[': dedentList(),
    'Mod-Enter': rotateSquareTask(),
    'Mod-Shift-Enter': rotateCircleTask(),
    'Mod-.': toggleListCollapsed(),
    // Google-Docs muscle memory: same kind unwraps, a different kind converts
    // in place, and a non-list block wraps.
    'Mod-Shift-7': toggleList({ kind: 'ordered', collapsed: false }),
    'Mod-Shift-8': toggleList({ kind: 'bullet', collapsed: false }),
    'Mod-Shift-9': toggleList({ kind: 'task', checked: false, collapsed: false }),
  }
  return defineKeymap(
    Object.fromEntries(
      Object.entries(bindings).map(([key, command]) => [key, whenEditable(command)]),
    ),
  )
}

/**
 * Handle Enter, Backspace, and Delete. This handles the Wordgard commands and
 * not the keys, because a virtual keyboard reports them only as `beforeinput`.
 */
function defineListInputHandlers(): GardState.Extension {
  const runBackspace = toWordgardCommand(
    // A heading turns into a paragraph before it leaves its item.
    whenEditable((state, dispatch, view) => {
      return !isCaretAtHeadingStart(state) && backspaceInList(state, dispatch, view)
    }),
  )
  const runDelete = toWordgardCommand(whenEditable(deleteInList))
  return [
    Command.handler(enter, toWordgardCommand(whenEditable(enterInList))),
    Command.handler(deleteUnit, (view, direction) => {
      return direction === 'backward' ? runBackspace(view, null) : runDelete(view, null)
    }),
  ]
}

/**
 * Split a paragraph inside its item when a desktop browser asks for a new
 * paragraph without an Enter key, for example for an editing command of the
 * system. Only the key opens a new item there.
 */
function defineParagraphInput(): GardState.Extension {
  return Wordgard.domEventHandler('beforeinput', (event, view) => {
    const { state } = view
    if (isMobile || event.inputType !== 'insertParagraph' || state.readOnly) return false
    const { parent } = state.sel.from
    if (parent.type !== Paragraph.type || !parent.parent || !isListNode(parent.parent.node)) {
      return false
    }
    const spec = splitTextblock(state, false)
    if (!spec) return false
    view.dispatch(spec)
    return true
  })
}

export function defineMeowdownList(): GardState.Extension {
  return [
    defineListKeymap(),
    defineListInputHandlers(),
    defineParagraphInput(),
    defineListInputRules(),
    defineCollapsedSelectionGuard(),
    defineListDOM(),
  ]
}
