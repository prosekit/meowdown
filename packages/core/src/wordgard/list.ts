import { noop } from '@ocavue/utils'
import { Command, selectedTextblocks } from 'wordgard/command'
import { Elt, Plot, type ChangeSet, type Pos } from 'wordgard/doc'
import { Decoration, InputRule, KeyBinding, Wordgard } from 'wordgard/editor'
import { history } from 'wordgard/history'
import { GardSelection, type GardState, type Transaction } from 'wordgard/state'

import { ListItem, Paragraph, type ListItemAttrs } from './schema.ts'

type Kind = ListItemAttrs['kind']
type ListOptions = Pick<ListItemAttrs, 'kind'> & Partial<ListItemAttrs>

function selectedBlocks(state: GardState) {
  if (state.readOnly) return []
  const selection = state.selection
  if (selection instanceof GardSelection.Node && selection.node.type === ListItem) {
    const item = state.doc.resolvePlot(selection.from)
    return item ? [item] : []
  }
  const blocks: Pos.Plot[] = []
  for (const block of selectedTextblocks(state)) {
    const item = block.isFirst && block.parent?.type === ListItem ? block.parent : block
    const last = blocks.at(-1)
    if (!last || last.after <= item.before) blocks.push(item)
  }
  return blocks
}

function replaceTag(item: Pos.Plot, attrs: ListItemAttrs): ChangeSet.Change {
  return { from: item.before, to: item.start, insert: [ListItem.of(attrs, item.node.marks)] }
}

function unwrap(item: Pos.Plot): ChangeSet.Change[] {
  return [
    { from: item.before, to: item.start },
    { from: item.end, to: item.after },
  ]
}

function setList(
  state: GardState,
  transform: (attrs?: ListItemAttrs) => ListOptions | undefined,
): Transaction.Spec | false {
  const changes: ChangeSet.Change[] = []
  for (const block of selectedBlocks(state)) {
    const attrs = block.node.tag.is(ListItem) ? block.node.tag.param : undefined
    const options = transform(attrs)
    if (!options) {
      if (attrs) changes.push(...unwrap(block))
      continue
    }
    const next: ListItemAttrs = {
      checked: false,
      collapsed: false,
      ...(attrs?.kind === options.kind ? attrs : {}),
      ...options,
    }
    if (attrs) changes.push(replaceTag(block, next))
    else if (
      block.parent &&
      state.schema.canContain(block.parent.type, ListItem) &&
      state.schema.canContain(ListItem, block.type)
    ) {
      changes.push(
        { from: block.before, insert: [ListItem.of(next)] },
        { from: block.after, insert: [Plot.End] },
      )
    }
  }
  return changes.length > 0 ? { changes, scrollIntoView: true } : false
}

export const wrapInList: Command.Pure<ListOptions> = ({ state }, options) => {
  return setList(state, () => options)
}
export const toggleList: Command.Pure<Kind> = ({ state }, kind) => {
  return setList(state, (attrs) => (attrs?.kind === kind ? undefined : { kind }))
}
export const wrapInCircleTask: Command.Pure = ({ state }) => {
  return setList(state, () => ({ kind: 'task', marker: '+' }))
}
export const wrapInSquareTask: Command.Pure = ({ state }) => {
  return setList(state, () => ({ kind: 'task', marker: '-' }))
}
export const cycleCheckableList: Command.Pure = ({ state }) => {
  return setList(state, (attrs) => ({
    kind: 'task',
    marker: attrs?.kind === 'task' && attrs.marker !== '+' ? '+' : '-',
  }))
}
export const cycleBulletOrderedList: Command.Pure = ({ state }) => {
  return setList(state, (attrs) => {
    if (attrs?.kind === 'ordered') return undefined
    return { kind: attrs?.kind === 'bullet' ? 'ordered' : 'bullet' }
  })
}

export const rotateTask: Command.Pure<'square' | 'circle'> = ({ state }, shape) => {
  return setList(state, (attrs) => {
    const circle = shape === 'circle'
    const matches = attrs?.kind === 'task' && (attrs.marker === '+') === circle
    if (matches && attrs.checked) return { kind: 'bullet' }
    return {
      kind: 'task',
      marker: circle ? '+' : matches ? attrs.marker : '-',
      checked: matches,
      collapsed: false,
    }
  })
}

function listRange(state: GardState) {
  const blocks = selectedBlocks(state)
  const first = blocks[0]
  const last = blocks.at(-1)
  if (
    !first ||
    !last ||
    blocks.some((block) => block.type !== ListItem || block.parent?.start !== first.parent?.start)
  )
    return
  return { first, last }
}

export const indentList: Command.Pure = ({ state }) => {
  const range = listRange(state)
  if (!range) return false
  const { first, last } = range
  const previous = first.previousSibling
  if (!previous?.isPlot || !previous.tag.is(ListItem)) return false
  const changes: ChangeSet.Change[] = []
  if (previous.tag.param.collapsed) {
    const position = state.doc.resolvePlot(first.before - previous.length)
    if (position) changes.push(replaceTag(position, { ...previous.tag.param, collapsed: false }))
  }
  changes.push(
    { from: first.before - 1, to: first.before },
    { from: last.after, insert: [Plot.End] },
  )
  return { changes, scrollIntoView: true }
}

export const dedentList: Command.Pure = ({ state }) => {
  const range = listRange(state)
  if (!range) return false
  const { first, last } = range
  if (first.parent?.type !== ListItem) return setList(state, noop)
  if (first.isFirst) return false
  return {
    changes: [
      { from: first.before, insert: [Plot.End] },
      { from: last.end, to: last.after },
    ],
    scrollIntoView: true,
  }
}

function canFold(item: Pos.Plot) {
  return (
    item.node.tag.is(ListItem) &&
    item.node.tag.param.kind === 'bullet' &&
    item.content.length >= 2 &&
    item.node.firstChild?.type !== ListItem
  )
}

function toggleMarker(item: Pos.Plot, kind: 'task' | 'bullet'): Transaction.Spec | false {
  const tag = item.node.tag
  if (!tag.is(ListItem) || tag.param.kind !== kind) return false
  const attrs = tag.param
  if (kind === 'task') return { changes: replaceTag(item, { ...attrs, checked: !attrs.checked }) }
  if (!canFold(item)) return false
  return { changes: replaceTag(item, { ...attrs, collapsed: !attrs.collapsed }) }
}

export const toggleTask: Command.Pure = ({ state }) => {
  const item = selectedBlocks(state)[0]
  return item ? toggleMarker(item, 'task') : false
}

export const toggleListCollapsed: Command.Pure = ({ state }) => {
  const item = selectedBlocks(state)[0]
  return item ? toggleMarker(item, 'bullet') : false
}

export const protectCollapsed: Command.Pure = ({ state }) => {
  const { from, to, empty } = state.selection
  if (state.readOnly || empty || (from === 0 && to === state.doc.length)) return false
  const changes: ChangeSet.Change[] = []
  state.doc.iterate(from, to, (node, pos) => {
    if (
      !node.isPlot ||
      !node.tag.is(ListItem) ||
      !node.tag.param.collapsed ||
      to <= pos + 1 + (node.firstChild?.length ?? 0)
    )
      return
    const item = state.doc.resolvePlot(pos)
    if (item) changes.push(replaceTag(item, { ...node.tag.param, collapsed: false }))
  })
  return changes.length > 0 ? { changes } : false
}

export const splitList: Command.Pure = ({ state }) => {
  if (state.readOnly) return false
  const block = state.sel.from.textblockParent
  const item = block?.parent
  if (!block?.isFirst || !item?.node.tag.is(ListItem) || state.selection.to > block.end)
    return false
  const attrs = item.node.tag.param
  const { from, to } = state.selection
  if (!block.node.contentLength && item.content.length === 1) return dedentList({ state }, null)
  const next = ListItem.of({ ...attrs, order: undefined, checked: false, collapsed: false })
  if (from === block.start && from === to && block.node.contentLength) {
    const empty = next.create([Paragraph.create()])
    return {
      changes: { from: item.before, insert: [empty] },
      selection: GardSelection.cursor(from + empty.length),
      scrollIntoView: true,
    }
  }
  if (from === block.end && attrs.collapsed) {
    return {
      changes: { from: item.after, insert: [next.create([Paragraph.create()])] },
      selection: GardSelection.cursor(item.after + 2),
      scrollIntoView: true,
    }
  }
  const nextBlock = to === block.end ? Paragraph : block.node.tag.split(false)
  return {
    changes: { from, to, insert: [Plot.End, Plot.End, next, nextBlock] },
    selection: GardSelection.cursor(from + 4),
    scrollIntoView: true,
  }
}

export const joinListUp: Command.Pure = ({ state }) => {
  const block = state.sel.from.textblockParent
  const item = block?.parent
  if (
    state.readOnly ||
    !state.selection.isCursor ||
    !block?.isFirst ||
    block.start !== state.selection.head ||
    item?.type !== ListItem
  )
    return false
  const previous = item.previousSibling
  if (!previous?.isPlot || !previous.tag.is(ListItem)) return dedentList({ state }, null)
  if (previous.tag.param.collapsed) {
    const before = state.doc.resolvePlot(item.before - previous.length)
    return before ? toggleMarker(before, 'bullet') : false
  }
  if (!previous.lastChild?.isPlot || !previous.lastChild.isTextblock) return false
  return {
    changes: { from: item.before - 2, to: block.start },
    selection: GardSelection.cursor(item.before - 2),
    scrollIntoView: true,
  }
}

const listRule = InputRule.define({
  expr: /^\s?(?:([-*+])|(\d{1,9})([.)])|\[([ x])\]) $/i,
  apply(state, match) {
    const { from, to } = match[0]
    const block = from.textblockParent
    if (!block || block.type !== Paragraph.type || block.start !== from.pos) return null
    const marker = (match[1]?.text ?? match[3]?.text) as ListItemAttrs['marker']
    const checked = match[4]?.text
    const attrs: ListItemAttrs = {
      kind: match[2] ? 'ordered' : checked || marker === '+' ? 'task' : 'bullet',
      checked: checked === 'x' || checked === 'X',
      collapsed: false,
      marker,
      taskMarker: checked === 'X' ? 'X' : undefined,
      order: match[2] ? Number(match[2].text) : undefined,
    }
    const spec = wrapInList({ state }, attrs)
    if (!spec || !spec.changes) return null
    return {
      changes: { merge: [spec.changes, { from: from.pos, to: to.pos }] },
      annotations: history.isolate.of(true),
    }
  },
})

const listShape = Decoration.Tag.shape(ListItem, (tag) => {
  const { kind, marker, checked, collapsed, order } = tag.param
  const attrs: Record<string, string> = { 'data-list-kind': kind, role: 'listitem' }
  if (collapsed) attrs['data-collapsed'] = 'true'
  if (kind === 'ordered' && order != null)
    attrs.style = 'counter-reset: meowdown-item ' + (order - 1)
  const target: Record<string, string> = { 'data-testid': 'list-marker', contenteditable: 'false' }
  if (kind === 'task') {
    target.role = 'checkbox'
    target['aria-checked'] = String(checked)
    target['data-shape'] = marker === '+' ? 'circle' : 'square'
  }
  if (kind === 'ordered') target['data-suffix'] = marker === ')' ? ')' : '.'
  const glyph = kind === 'bullet' ? (collapsed ? '▸' : '•') : kind === 'task' && checked ? '✓' : ''
  return Elt.mk('div', attrs, [
    Elt.mk('span', target, [glyph]),
    Elt.mk('div', { 'data-list-content': '' }, [0]),
  ])
})

const listTheme = Wordgard.theme({
  '[data-list-kind]': { position: 'relative', paddingInlineStart: '1.6em' },
  '[data-list-kind="ordered"]': { counterIncrement: 'meowdown-item' },
  '[data-list-kind="ordered"]:not([data-list-kind="ordered"] + [data-list-kind])': {
    counterReset: 'meowdown-item',
  },
  '[data-testid="list-marker"]': {
    position: 'absolute',
    insetInlineStart: '0',
    top: '0',
    width: '1.35em',
    textAlign: 'center',
    cursor: 'pointer',
    userSelect: 'none',
    WebkitUserSelect: 'none',
  },
  '[data-suffix]::before': { content: 'counter(meowdown-item) attr(data-suffix)' },
  '[data-shape]': {
    border: '1px solid currentColor',
    borderRadius: '0.2em',
    height: '1em',
    width: '1em',
    lineHeight: '1em',
    marginTop: '0.22em',
  },
  '[data-shape="circle"]': { borderRadius: '50%' },
  '[data-collapsed] > [data-list-content] > :not(:first-child)': { display: 'none' },
})

const listClicks = Wordgard.domEventHandler('mousedown', (event, editor) => {
  if (editor.state.readOnly || event.button !== 0 || !(event.target instanceof Element))
    return false
  const parent = event.target.closest('[data-testid="list-marker"]')?.parentElement
  if (!parent) return false
  const found = editor.nodeFromDOM(parent)
  const item = found && editor.state.doc.resolvePlot(found.pos)
  if (!item?.node.tag.is(ListItem)) return false
  const spec = toggleMarker(item, item.node.tag.param.kind === 'task' ? 'task' : 'bullet')
  if (spec) editor.dispatch(spec)
  return true
})

export const listEditing: GardState.Extension = [
  listShape,
  listTheme,
  listClicks,
  listRule,
  KeyBinding.of({ key: 'Enter', run: protectCollapsed }),
  KeyBinding.of({ key: 'Backspace', run: protectCollapsed }),
  KeyBinding.of({ key: 'Delete', run: protectCollapsed }),
  KeyBinding.of({ key: 'Enter', run: splitList }),
  KeyBinding.of({ key: 'Backspace', run: joinListUp }),
  KeyBinding.of({ key: 'Tab', run: indentList, shift: dedentList }),
  KeyBinding.of({ key: 'Mod-]', run: indentList }),
  KeyBinding.of({ key: 'Mod-[', run: dedentList }),
  KeyBinding.of({
    key: 'Mod-Enter',
    run: Command.bind(rotateTask, 'square'),
    shift: Command.bind(rotateTask, 'circle'),
  }),
  KeyBinding.of({ key: 'Mod-.', run: toggleListCollapsed }),
  KeyBinding.of({ key: 'Mod-Shift-7', run: Command.bind(toggleList, 'ordered') }),
  KeyBinding.of({ key: 'Mod-Shift-8', run: Command.bind(toggleList, 'bullet') }),
  KeyBinding.of({ key: 'Mod-Shift-9', run: Command.bind(toggleList, 'task') }),
]
