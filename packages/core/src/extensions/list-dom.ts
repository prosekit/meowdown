import { ChangeSet, Elt, type Plot } from 'wordgard/doc'
import { Decoration, Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { isCollapsibleBullet, moveSelectionOutOfCollapsed } from './list-collapse.ts'
import {
  findInsertPosition,
  getListAttrs,
  isHiddenWrapper,
  isListNode,
  ListTransform,
} from './list-transform.ts'
import type { MeowdownListAttrs } from './node-attrs.ts'

function getListAttributes(node: Plot): Record<string, string> {
  const { kind, order, checked, collapsed, marker, taskMarker, markerGap } = getListAttrs(node)
  const attributes: Record<string, string> = { class: 'prosemirror-flat-list' }
  if (!isHiddenWrapper(node)) attributes['data-list-kind'] = kind ?? 'bullet'
  if (order != null) attributes['data-list-order'] = String(order)
  if (checked) attributes['data-list-checked'] = ''
  if (collapsed) attributes['data-list-collapsed'] = ''
  if (node.content.length >= 2) attributes['data-list-collapsable'] = ''
  if (marker === ')' || marker === '*' || marker === '+') attributes['data-list-marker'] = marker
  if (taskMarker === 'X') attributes['data-list-task-marker'] = 'X'
  if (markerGap === 2 || markerGap === 3 || markerGap === 4) {
    attributes['data-list-marker-gap'] = String(markerGap)
  }
  if (order != null) attributes.style = `--prosemirror-flat-list-order: ${order};`
  return attributes
}

const collapsable = /* @__PURE__ */ Decoration.Point.attributes({ 'data-list-collapsable': '' })

/**
 * The decoration for what the item's tag does not tell: whether it has content
 * to hide, and whether it shows a marker.
 */
function getItemDecoration(node: Plot): Decoration.Point | undefined {
  if (isHiddenWrapper(node)) {
    return Decoration.Point.shape(
      Elt.mk('div', getListAttributes(node), [Elt.mk('div', { class: 'list-content' }, [0])]),
    )
  }
  return node.content.length >= 2 ? collapsable : undefined
}

function createItemDecorations(doc: Plot.Doc): Decoration.Point.Set {
  return Decoration.Point.set((add) => {
    doc.iterate((node, position) => {
      if (node.isPlot && node.inlineContent) return false
      const decoration = isListNode(node) ? getItemDecoration(node) : undefined
      if (decoration) add(decoration, position)
      return true
    })
  })
}

function updateItemDecorations(
  decorations: Decoration.Point.Set,
  transaction: Transaction,
): Decoration.Point.Set {
  const { changes, newDoc } = transaction
  const mapped = decorations.map(changes)
  const updated = new Map<number, Decoration.Point | undefined>()
  changes.iterChangedRanges((_fromA, _toA, from, to) => {
    newDoc.iterate(from, to, (node, position) => {
      if (!isListNode(node) || updated.has(position)) return
      const decoration = getItemDecoration(node)
      const current = mapped.at(position)
      const isSame = decoration && current ? decoration.eq(current) : decoration === current
      if (!isSame) updated.set(position, decoration)
    })
  })
  if (updated.size === 0) return mapped
  const sorted = Array.from(updated).sort(([x], [y]) => x - y)
  return mapped.modify({
    filter: (_value, position) => !updated.has(position),
    add: (add) => {
      for (const [position, decoration] of sorted) {
        if (decoration) add(decoration, position)
      }
    },
  })
}

const itemDecorations = /* @__PURE__ */ GardState.Field.define<Decoration.Point.Set>({
  name: 'meowdown-list-items',
  create: (state) => createItemDecorations(state.doc),
  update: (decorations, transaction) => {
    return transaction.docChanged ? updateItemDecorations(decorations, transaction) : decorations
  },
  provide: (field) => Decoration.Point.source.of((state) => state.field(field)),
})

/**
 * The attributes after a click on the marker: a task toggles its checkbox, and a
 * collapsible bullet toggles its fold.
 */
function getAttrsAfterClick(node: Plot): MeowdownListAttrs | undefined {
  const { kind, checked, collapsed } = getListAttrs(node)
  if (kind === 'task') return { checked: !checked }
  if (isCollapsibleBullet(node)) return { collapsed: !collapsed }
  return undefined
}

function findMarker(event: Event): Element | undefined {
  const { target } = event
  if (!(target instanceof Element)) return undefined
  return target.closest('.list-marker-click-target') ?? undefined
}

function defineMarkerClick(): GardState.Extension {
  return [
    Wordgard.domEventHandler('mousedown', (event, view) => {
      const marker = findMarker(event)
      if (!marker) return false
      event.preventDefault()
      const found = view.nodeFromDOM(marker)
      if (!found || !isListNode(found.node)) return true
      const attrs = getAttrsAfterClick(found.node)
      if (attrs) {
        const transform = new ListTransform(view.state)
        transform.setListAttrs(found.pos, attrs)
        moveSelectionOutOfCollapsed(transform)
        view.dispatch(transform.toSpec())
      }
      return true
    }),
    // The document state sets the checkbox, not the browser.
    Wordgard.domEventHandler('click', (event) => {
      if (!findMarker(event)) return false
      event.preventDefault()
      return true
    }),
  ]
}

/**
 * Drop a dragged list item before an item instead of making it the first child
 * of that item.
 */
function defineListDrop(): GardState.Extension {
  return Wordgard.dropHandler.of((view, _event, position, dragged) => {
    if (!dragged || !('from' in dragged)) return false
    const { doc } = view.state
    const node = doc.nodeAt(dragged.from)
    if (!isListNode(node) || dragged.from + node.length !== dragged.to) return false

    const target = findInsertPosition(doc.resolve(position))
    if (target == null || (target >= dragged.from && target <= dragged.to)) return false
    const { parent, index } = doc.resolve(target)
    if (!isListNode(parent.node) || index !== 0) return false

    const changes = ChangeSet.create(doc, [
      { from: dragged.from, to: dragged.to },
      { from: parent.before, insert: [node] },
    ])
    view.focus()
    view.dispatch({
      changes,
      selection: GardSelection.node(changes.mapPos(parent.before, -1), node),
      userEvent: 'move.drop',
    })
    return true
  })
}

export function defineListDOM(): GardState.Extension {
  return [itemDecorations, defineMarkerClick(), defineListDrop()]
}
