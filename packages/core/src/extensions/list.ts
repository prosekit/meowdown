import type { Command } from 'wordgard/command'
import { Plot, type ChangeSet, type Node, type Pos } from 'wordgard/doc'
import { Decoration, Widget, type Wordgard } from 'wordgard/editor'
import { history } from 'wordgard/history'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { defineKeymap, union } from '../editor.ts'
import {
  DEFAULT_LIST_PARAM,
  MeowdownList,
  MeowdownParagraph,
  type ListKind,
  type ListMarker,
  type MeowdownListParam,
} from '../schema/index.ts'

import { defineBlockInputRule } from './block-rule.ts'

export type { ListMarker }
export type MeowdownListAttrs = MeowdownListParam

function mergeListParam(
  base: Partial<MeowdownListParam> | undefined,
  overrides?: Partial<MeowdownListParam>,
): MeowdownListParam {
  return {
    ...DEFAULT_LIST_PARAM,
    ...base,
    ...overrides,
  }
}

function isCollapsibleBullet(node: Node): boolean {
  return (
    node.isPlot &&
    node.type === MeowdownList &&
    (node.tag.param as MeowdownListParam).kind === 'bullet' &&
    node.content.length >= 2 &&
    node.content[0].type !== MeowdownList
  )
}

function findEnclosingList(state: GardState): Pos.Plot | null {
  return state.sel.from.matchingParent((plot) => plot.type === MeowdownList)
}

function getListAtSelection(state: GardState): {
  listPlot: Pos.Plot
  param: MeowdownListParam
  isFirstChild: boolean
} | null {
  const { selection } = state
  if (selection instanceof GardSelection.Node && selection.node.type === MeowdownList) {
    const plot = state.doc.resolvePlot(selection.from)
    if (plot) {
      return {
        listPlot: plot,
        param: plot.tag.param as MeowdownListParam,
        isFirstChild: true,
      }
    }
  }

  const pos = state.sel.from
  const listPlot = pos.matchingParent((plot) => plot.type === MeowdownList)
  if (!listPlot) return null

  const firstChild = listPlot.node.content[0]
  const firstChildEnd = firstChild ? listPlot.start + firstChild.length : listPlot.start
  const isFirstChild = pos.pos <= firstChildEnd

  return {
    listPlot,
    param: listPlot.tag.param as MeowdownListParam,
    isFirstChild,
  }
}

function getListAttrsAtSelection(state: GardState): MeowdownListParam | null {
  const info = getListAtSelection(state)
  if (!info || !info.isFirstChild) return null
  return info.param
}

const listMarkerWidget = Widget.define<MeowdownListParam>({
  eq(a, b) {
    return (
      a.kind === b.kind &&
      a.checked === b.checked &&
      a.collapsed === b.collapsed &&
      a.order === b.order &&
      a.marker === b.marker
    )
  },
  propagateEvent(event) {
    return event.type !== 'mousedown' && event.type !== 'click'
  },
  render(param, wg: Wordgard) {
    const marker = document.createElement('div')
    marker.className = 'list-marker'
    marker.setAttribute('contenteditable', 'false')

    if (param.kind === 'task') {
      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.checked = param.checked
      checkbox.tabIndex = -1
      marker.appendChild(checkbox)
    } else if (param.kind === 'toggle') {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'list-toggle-button'
      button.tabIndex = -1
      button.setAttribute('aria-expanded', String(!param.collapsed))
      marker.appendChild(button)
    }

    marker.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return
      const found = wg.nodeFromDOM(marker)
      if (!found || !found.node.isPlot || found.node.type !== MeowdownList) return

      const currentParam = found.node.tag.param as MeowdownListParam
      let nextParam: MeowdownListParam | null = null

      if (currentParam.kind === 'task') {
        nextParam = { ...currentParam, checked: !currentParam.checked }
      } else if (currentParam.kind === 'toggle' || isCollapsibleBullet(found.node)) {
        nextParam = { ...currentParam, collapsed: !currentParam.collapsed }
      }

      if (!nextParam) return
      event.preventDefault()
      event.stopPropagation()

      const nextTag = MeowdownList.of(nextParam, found.node.marks)
      wg.dispatch({
        changes: { from: found.pos, to: found.pos + 1, insert: [nextTag] },
        userEvent: 'input',
      })
    })

    return marker
  },
})

function defineListMarkerDecoration(): GardState.Extension {
  return Decoration.Tag.widget(MeowdownList, 'start', (tag) => listMarkerWidget.of(tag.param))
}

export function wrapInList(attrs?: Partial<MeowdownListAttrs>): Command.Pure {
  return ({ state }) => {
    const info = getListAtSelection(state)
    if (info && info.isFirstChild) {
      const nextParam = mergeListParam(info.param, attrs)
      const nextTag = MeowdownList.of(nextParam, info.listPlot.node.marks)
      return {
        changes: { from: info.listPlot.before, to: info.listPlot.start, insert: [nextTag] },
        scrollIntoView: true,
        userEvent: 'wrap',
      }
    }

    const block = state.sel.from.textblockParent
    if (!block || !block.parent) return false
    if (!state.schema.canContain(block.parent.type, MeowdownList)) return false

    const tag = MeowdownList.of(mergeListParam(attrs))
    return {
      changes: [
        { from: block.before, to: block.before, insert: [tag] },
        { from: block.after, to: block.after, insert: [Plot.End] },
      ],
      scrollIntoView: true,
      userEvent: 'wrap',
    }
  }
}

export function unwrapList(): Command.Pure {
  return ({ state }) => {
    const listPlot = findEnclosingList(state)
    if (!listPlot) return false
    return {
      changes: [
        { from: listPlot.before, to: listPlot.start },
        { from: listPlot.end, to: listPlot.after },
      ],
      scrollIntoView: true,
      userEvent: 'unwrap',
    }
  }
}

export function toggleList(attrsOrKind: Partial<MeowdownListAttrs> | ListKind): Command.Pure {
  const attrs: Partial<MeowdownListAttrs> =
    typeof attrsOrKind === 'string' ? { kind: attrsOrKind } : attrsOrKind

  return (target) => {
    const info = getListAtSelection(target.state)
    if (info && info.isFirstChild) {
      const targetKind = attrs.kind ?? 'bullet'
      const sameKind = info.param.kind === targetKind
      const sameMarker = attrs.marker === undefined || info.param.marker === attrs.marker
      if (sameKind && sameMarker) {
        return unwrapList()(target, null)
      }
    }
    return wrapInList(attrs)(target, null)
  }
}

export function indentList(): Command.Pure {
  return ({ state }) => {
    const listPlot = findEnclosingList(state)
    if (!listPlot) return false
    const prev = listPlot.previousSibling
    if (!prev || !prev.isPlot || prev.type !== MeowdownList) return false

    return {
      changes: [
        { from: listPlot.before - 1, to: listPlot.before },
        { from: listPlot.after, to: listPlot.after, insert: [Plot.End] },
      ],
      scrollIntoView: true,
      userEvent: 'wrap',
    }
  }
}

export function dedentList(): Command.Pure {
  return (target) => {
    const { state } = target
    const listPlot = findEnclosingList(state)
    if (!listPlot) return false

    const parent = listPlot.parent
    if (parent && parent.type === MeowdownList) {
      if (listPlot.after === parent.end) {
        return {
          changes: [
            { from: listPlot.before, to: listPlot.before, insert: [Plot.End] },
            { from: parent.end, to: parent.after },
          ],
          scrollIntoView: true,
          userEvent: 'unwrap',
        }
      }
      return {
        changes: [
          { from: listPlot.before, to: listPlot.before, insert: [Plot.End] },
          { from: listPlot.end, to: listPlot.after },
        ],
        scrollIntoView: true,
        userEvent: 'unwrap',
      }
    }

    return unwrapList()(target, null)
  }
}

export function splitList(): Command.Pure {
  return (target) => {
    const { state } = target
    const info = getListAtSelection(state)
    if (!info || !info.isFirstChild) return false

    const { listPlot, param } = info
    const block = state.sel.from.textblockParent
    if (!block) return false

    // Empty first block: dedent nested item, or lift top-level item out of list.
    if (state.selection.isCursor && block.node.contentLength === 0) {
      return dedentList()(target, null)
    }

    const from = state.selection.from
    const to = state.selection.to
    const nextParam: MeowdownListParam = {
      ...param,
      checked: false,
      collapsed: false,
      order: param.kind === 'ordered' && param.order != null ? param.order + 1 : null,
    }
    const nextListTag = MeowdownList.of(nextParam, listPlot.node.marks)

    if (param.collapsed && state.selection.isCursor && from === block.end) {
      const insertPos = listPlot.after
      return {
        changes: {
          from: insertPos,
          to: insertPos,
          insert: [nextListTag.create([MeowdownParagraph.create([])])],
        },
        selection: GardSelection.cursor(insertPos + 2),
        scrollIntoView: true,
        userEvent: 'split',
      }
    }

    return {
      changes: {
        from,
        to,
        insert: [Plot.End, Plot.End, nextListTag, MeowdownParagraph],
      },
      selection: GardSelection.cursor(from + 4),
      scrollIntoView: true,
      userEvent: 'split',
    }
  }
}

export function toggleCollapsed(): Command.Pure {
  return ({ state }) => {
    const listPlot = findEnclosingList(state)
    if (!listPlot) return false
    const param = listPlot.tag.param as MeowdownListParam
    if (param.kind !== 'toggle' && !isCollapsibleBullet(listPlot.node)) return false
    const nextTag = MeowdownList.of({ ...param, collapsed: !param.collapsed }, listPlot.node.marks)
    return {
      changes: { from: listPlot.before, to: listPlot.start, insert: [nextTag] },
      userEvent: 'input',
    }
  }
}

export const toggleListCollapsed = toggleCollapsed

export function toggleTaskChecked(): Command.Pure {
  return ({ state }) => {
    const info = getListAtSelection(state)
    if (!info || info.param.kind !== 'task') return false
    const nextTag = MeowdownList.of(
      { ...info.param, checked: !info.param.checked },
      info.listPlot.node.marks,
    )
    return {
      changes: { from: info.listPlot.before, to: info.listPlot.start, insert: [nextTag] },
      userEvent: 'input',
    }
  }
}

export function moveList(direction: 'up' | 'down'): Command.Pure {
  return ({ state }) => {
    const listPlot = findEnclosingList(state)
    if (!listPlot || !listPlot.parent) return false

    const sibling = direction === 'up' ? listPlot.previousSibling : listPlot.nextSibling
    if (!sibling || !sibling.isPlot || sibling.type !== MeowdownList) return false

    const first = direction === 'up' ? sibling : listPlot.node
    const second = direction === 'up' ? listPlot.node : sibling
    const start = direction === 'up' ? listPlot.before - sibling.length : listPlot.before
    const end = start + first.length + second.length
    const delta = direction === 'up' ? -sibling.length : sibling.length

    return {
      changes: { from: start, to: end, insert: [second, first] },
      selection: GardSelection.range(state.selection.anchor + delta, state.selection.head + delta),
      scrollIntoView: true,
      userEvent: 'move',
    }
  }
}

export function wrapInCircleTask(): Command.Pure {
  return wrapInList({ kind: 'task', marker: '+' })
}

export function wrapInSquareTask(): Command.Pure {
  return wrapInList({ kind: 'task', marker: null })
}

export function cycleCheckableList(): Command.Pure {
  return (target) => {
    const attrs = getListAttrsAtSelection(target.state)
    if (attrs?.kind !== 'task') {
      return wrapInList({ kind: 'task', marker: null, checked: false })(target, null)
    }
    return attrs.marker === '+'
      ? wrapInSquareTask()(target, null)
      : wrapInCircleTask()(target, null)
  }
}

export function cycleBulletOrderedList(): Command.Pure {
  return (target) => {
    const attrs = getListAttrsAtSelection(target.state)
    if (attrs?.kind === 'bullet' || attrs?.kind === 'ordered') {
      return toggleList({
        kind: 'ordered',
        marker: null,
        checked: false,
        collapsed: false,
      })(target, null)
    }
    return wrapInList({
      kind: 'bullet',
      marker: null,
      checked: false,
      collapsed: false,
    })(target, null)
  }
}

export function rotateSquareTask(): Command.Pure {
  return (target) => {
    const attrs = getListAttrsAtSelection(target.state)
    const isSquare = attrs?.kind === 'task' && attrs.marker !== '+'
    let next: Partial<MeowdownListAttrs>
    if (isSquare && !attrs?.checked) {
      next = { kind: 'task', marker: attrs?.marker ?? null, checked: true }
    } else if (isSquare && attrs?.checked) {
      next = { kind: 'bullet', marker: null, checked: false }
    } else {
      next = { kind: 'task', marker: null, checked: false }
    }
    return wrapInList(next)(target, null)
  }
}

export function rotateCircleTask(): Command.Pure {
  return (target) => {
    const attrs = getListAttrsAtSelection(target.state)
    const isCircle = attrs?.kind === 'task' && attrs.marker === '+'
    let next: Partial<MeowdownListAttrs>
    if (isCircle && !attrs?.checked) {
      next = { kind: 'task', marker: '+', checked: true }
    } else if (isCircle && attrs?.checked) {
      next = { kind: 'bullet', marker: null, checked: false }
    } else {
      next = { kind: 'task', marker: '+', checked: false }
    }
    return wrapInList(next)(target, null)
  }
}

const backspaceInList: Command.Pure = (target) => {
  const { state } = target
  if (!state.selection.isCursor) return false
  const info = getListAtSelection(state)
  if (!info || !info.isFirstChild) return false
  const block = state.sel.from.textblockParent
  if (!block || state.sel.from.pos !== block.start) return false
  return dedentList()(target, null)
}

function applyListInputRule(
  state: GardState,
  fromPos: number,
  toPos: number,
  param: MeowdownListParam,
): Transaction.Spec | null {
  const resolved = state.doc.resolve(fromPos)
  const block = resolved.textblockParent
  if (!block || fromPos !== block.start) return null

  const listPlot = block.parent?.type === MeowdownList ? block.parent : null
  const tag = MeowdownList.of(param)

  if (listPlot && block.index === 0) {
    const changes: ChangeSet.Change[] = [
      { from: listPlot.before, to: listPlot.start, insert: [tag] },
      { from: fromPos, to: toPos },
    ]
    return {
      changes,
      selection: GardSelection.cursor(block.start),
      annotations: history.isolate.of(true),
      scrollIntoView: true,
      userEvent: 'input',
    }
  }

  if (!block.parent || !state.schema.canContain(block.parent.type, MeowdownList)) return null

  const changes: ChangeSet.Change[] = [
    { from: block.before, to: block.before, insert: [tag] },
    { from: fromPos, to: toPos },
    { from: block.after, to: block.after, insert: [Plot.End] },
  ]
  return {
    changes,
    selection: GardSelection.cursor(block.start + 1),
    annotations: history.isolate.of(true),
    scrollIntoView: true,
    userEvent: 'input',
  }
}

function defineMeowdownListInputRules(): GardState.Extension {
  return union(
    // `- ` or `* ` -> bullet list
    defineBlockInputRule(/^([-*])\s$/, (state, match) => {
      const ch = match[1]?.text
      return applyListInputRule(
        state,
        match[0].from.pos,
        match[0].to.pos,
        mergeListParam({ kind: 'bullet', marker: ch === '*' ? '*' : null }),
      )
    }),
    // `+ ` -> circle checkbox task
    defineBlockInputRule(/^\s?\+\s$/, (state, match) =>
      applyListInputRule(
        state,
        match[0].from.pos,
        match[0].to.pos,
        mergeListParam({ kind: 'task', marker: '+', checked: false, collapsed: false }),
      ),
    ),
    // `1. ` or `1) ` -> ordered list
    defineBlockInputRule(/^(\d+)([.)])\s$/, (state, match) => {
      const orderText = match[1]?.text ?? '1'
      const sep = match[2]?.text
      const order = Number.parseInt(orderText, 10)
      return applyListInputRule(
        state,
        match[0].from.pos,
        match[0].to.pos,
        mergeListParam({
          kind: 'ordered',
          order: Number.isFinite(order) ? order : 1,
          marker: sep === ')' ? ')' : null,
        }),
      )
    }),
    // `[ ] ` or `[x] ` or `[X] ` -> square checkbox task
    defineBlockInputRule(/^\[([ xX]?)\]\s$/, (state, match) => {
      const inner = match[1]?.text ?? ''
      const checked = inner === 'x' || inner === 'X'
      return applyListInputRule(
        state,
        match[0].from.pos,
        match[0].to.pos,
        mergeListParam({
          kind: 'task',
          checked,
          marker: null,
          taskMarker: inner === 'X' ? 'X' : null,
        }),
      )
    }),
    // `>> ` -> toggle list
    defineBlockInputRule(/^>>\s$/, (state, match) =>
      applyListInputRule(
        state,
        match[0].from.pos,
        match[0].to.pos,
        mergeListParam({ kind: 'toggle', collapsed: false }),
      ),
    ),
  )
}

function defineMeowdownListKeymap(): GardState.Extension {
  return defineKeymap({
    Enter: (wg) => splitList()(wg, null),
    Backspace: (wg) => backspaceInList(wg, null),
    Tab: (wg) => indentList()(wg, null),
    'Shift-Tab': (wg) => dedentList()(wg, null),
    'Mod-]': (wg) => indentList()(wg, null),
    'Mod-[': (wg) => dedentList()(wg, null),
    'Mod-Enter': (wg) => rotateSquareTask()(wg, null),
    'Mod-Shift-Enter': (wg) => rotateCircleTask()(wg, null),
    'Mod-.': (wg) => toggleCollapsed()(wg, null),
    'Mod-Shift-7': (wg) => toggleList({ kind: 'ordered', collapsed: false })(wg, null),
    'Mod-Shift-8': (wg) => toggleList({ kind: 'bullet', collapsed: false })(wg, null),
    'Mod-Shift-9': (wg) => toggleList({ kind: 'task', checked: false, collapsed: false })(wg, null),
  })
}

export function defineMeowdownList(): GardState.Extension {
  return union(
    GardState.schemaElement.of(MeowdownList),
    defineListMarkerDecoration(),
    defineMeowdownListInputRules(),
    defineMeowdownListKeymap(),
  )
}
