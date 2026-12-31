import { Command } from 'wordgard/command'
import type { Node as GardNode, Plot } from 'wordgard/doc'
import { KeyBinding, Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { serializeClipboardSlice } from './clipboard.ts'
import { ListItem, Frontmatter } from './schema.ts'
import { isSelectionInTableCell } from './table.ts'

export interface DragBlock {
  pos: number
  node: GardNode
  dom: Element
}

interface DragSource {
  editor: Wordgard
  doc: Plot.Doc
  selection: GardSelection
  block?: DragBlock
}

let source: DragSource | undefined
let indicatedEditor: Wordgard | undefined

function indicateDrop(editor?: Wordgard, rect?: DOMRect) {
  if (indicatedEditor && indicatedEditor !== editor)
    indicatorListeners.get(indicatedEditor)?.(undefined)
  indicatedEditor = rect ? editor : undefined
  if (editor) indicatorListeners.get(editor)?.(rect)
}
const indicatorListeners = new WeakMap<Wordgard, (rect: DOMRect | undefined) => void>()

export function observeBlockDrop(editor: Wordgard, listener: (rect: DOMRect | undefined) => void) {
  indicatorListeners.set(editor, listener)
  return () => {
    if (indicatedEditor === editor) indicatedEditor = undefined
    indicatorListeners.delete(editor)
  }
}

export function getDragBlock(editor: Wordgard, target: Element): DragBlock | undefined {
  const hit = editor.nodeFromDOM(target)
  if (!hit) return
  let { pos, node } = hit
  const resolved = editor.state.doc.resolve(pos)
  for (let depth = resolved.depth; depth > 0 && node.type !== ListItem; depth--) {
    const parent = resolved.parentAt(depth)
    pos = parent.before
    node = parent.node
  }
  if (node.type === Frontmatter || !node.isBlock) return
  const dom = editor.nodeDOM(pos)
  if (dom) return { pos, node, dom }
}

export function selectDragBlock(editor: Wordgard, block: DragBlock) {
  if (editor.state.readOnly || editor.state.doc.nodeAt(block.pos) !== block.node) return false
  editor.dispatch({
    selection: GardSelection.node(block.pos, block.node),
    userEvent: 'select.pointer',
  })
  return true
}

export function startBlockDrag(editor: Wordgard, block: DragBlock, data: DataTransfer) {
  if (!selectDragBlock(editor, block)) return false
  const { doc, selection } = editor.state
  const { text, html } = serializeClipboardSlice(selection.toSlice(doc))
  data.setData('text/plain', text)
  data.setData('text/html', html)
  data.effectAllowed = 'copyMove'
  data.setDragImage(block.dom, 0, 0)
  source = { editor, doc, selection, block }
  return true
}

function finishDrag(dropEffect: string | undefined) {
  const drag = source
  source = undefined
  indicateDrop()
  if (!drag || dropEffect !== 'move') return
  const { editor, selection, doc } = drag
  if (editor.state.readOnly || editor.state.doc !== doc || !editor.dom.isConnected) return
  const { from, to } = selection
  editor.dispatch({ changes: { correct: { from, to } }, userEvent: 'delete.drag' })
}

export function endBlockDrag(editor: Wordgard, dropEffect: string | undefined) {
  if (source?.editor === editor) finishDrag(dropEffect)
}

function copiesBlock(event: DragEvent) {
  return /Mac|iPhone|iPad/.test(navigator.platform) ? event.altKey : event.ctrlKey
}

function targetBlock(editor: Wordgard, event: DragEvent) {
  if (!source?.block || editor.state.readOnly || !(event.target instanceof Element)) return
  const target = getDragBlock(editor, event.target)
  if (!target) return
  const rect = target.dom.getBoundingClientRect()
  const before = event.clientY < rect.top + rect.height / 2
  const pos = before ? target.pos : target.pos + target.node.length
  const { selection } = source
  if (
    source.editor === editor &&
    pos >= selection.from &&
    pos <= selection.to &&
    !copiesBlock(event)
  )
    return
  return { pos, rect: new DOMRect(rect.left, (before ? rect.top : rect.bottom) - 1, rect.width, 2) }
}

function dropBlock(editor: Wordgard, event: DragEvent) {
  const drag = source
  if (!drag?.block || editor.state.readOnly) return false
  const target = targetBlock(editor, event)
  indicateDrop(editor)
  if (!target) {
    finishDrag('none')
    return true
  }
  const move =
    !copiesBlock(event) && drag.editor.state.doc === drag.doc && !drag.editor.state.readOnly
  const { from, to } = drag.selection
  const { pos } = target
  const insert = { from: pos, insert: [drag.block.node] }
  const local = move && editor === drag.editor
  const changes = local
    ? [{ from, to }, insert].sort((left, right) => left.from - right.from)
    : [insert]
  const destination = local && pos > to ? pos - (to - from) : pos
  editor.dispatch({
    changes: { correct: changes },
    selection: GardSelection.node(destination, drag.block.node),
    userEvent: local ? 'move.drop' : 'input.drop',
  })
  finishDrag(move && !local ? 'move' : 'copy')
  editor.focus()
  return true
}

export const moveBlock: Command.Pure<-1 | 1> = ({ state }, direction) => {
  if (state.readOnly || isSelectionInTableCell(state)) return false
  const { selection, doc } = state
  let block = doc.resolveNode(selection.from)
  if (!(selection instanceof GardSelection.Node)) {
    const resolved = doc.resolve(selection.from)
    if (!resolved.depth) return false
    block = resolved.parentAt(1)
    for (let depth = resolved.depth; depth > 1; depth--) {
      const parent = resolved.parentAt(depth)
      if (parent.type === ListItem) {
        block = parent
        break
      }
    }
  }
  if (!block || selection.to > block.after || block.type === Frontmatter) return false
  const sibling = direction < 0 ? block.previousSibling : block.nextSibling
  if (!sibling || sibling.type === Frontmatter) return false
  const delta = direction * sibling.length
  return {
    changes: {
      from: direction < 0 ? block.before + delta : block.before,
      to: direction < 0 ? block.after : block.after + delta,
      insert: direction < 0 ? [block.node, sibling] : [sibling, block.node],
    },
    selection:
      selection instanceof GardSelection.Node
        ? GardSelection.node(selection.from + delta, block.node)
        : GardSelection.range(selection.anchor + delta, selection.head + delta),
    scrollIntoView: true,
  }
}

export function startTextDrag(editor: Wordgard) {
  const { selection, doc } = editor.state
  if (!selection.empty) source = { editor, selection, doc }
}

export function defineCrossEditorDrag(): GardState.Extension {
  return [
    KeyBinding.of({ key: 'Alt-ArrowUp', run: Command.bind(moveBlock, -1) }),
    KeyBinding.of({ key: 'Alt-ArrowDown', run: Command.bind(moveBlock, 1) }),
    Wordgard.domEventObserver('dragstart', (_event, editor) => {
      startTextDrag(editor)
    }),
    Wordgard.domEventObserver('dragend', (event, editor) => {
      return endBlockDrag(editor, event.dataTransfer?.dropEffect)
    }),
    Wordgard.domEventHandler('dragover', (event, editor) => {
      if (!source?.block || editor.state.readOnly) return false
      const target = targetBlock(editor, event)
      indicateDrop(editor, target?.rect)
      if (event.dataTransfer)
        event.dataTransfer.dropEffect = target ? (copiesBlock(event) ? 'copy' : 'move') : 'none'
      return true
    }),
    Wordgard.domEventObserver('dragleave', (event, editor) => {
      if (
        !(event.relatedTarget instanceof Node) ||
        !editor.contentDOM.contains(event.relatedTarget)
      )
        indicateDrop(editor)
    }),
    Wordgard.domEventHandler('drop', (event, editor) => {
      if (source?.block) return dropBlock(editor, event)
      if (source?.editor === editor) source = undefined
      return false
    }),
  ]
}
