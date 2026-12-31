import { Menu } from '@base-ui/react/menu'
import {
  Command,
  addTableColumnBefore,
  addTableColumnAfter,
  addTableRowAbove,
  addTableRowBelow,
  deleteTableColumn,
  deleteTableRow,
  deleteTable,
  deleteCellSelection,
  getTableColumnAlign,
  setTableColumnAlign,
  selectTableColumn,
  selectTableRow,
  moveTableAxis,
  tableAtCell,
  type TableAxis,
  Wordgard,
} from '@meowdown/core/wordgard'
import { use, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { useEditor, useExtension } from '../hooks/wordgard.ts'

import { CollisionBoundaryContext } from './collision-boundary.ts'
import { Icon } from './icon.tsx'
import styles from './table-handle.module.css'
import { useHandlePosition } from './use-handle-position.ts'

interface CellHit {
  cell: HTMLTableCellElement
  pos: number
  rect: DOMRect
  table: DOMRect
}

function hitCell(editor: Wordgard, target: EventTarget | null) {
  if (!(target instanceof Element) || !editor.contentDOM.contains(target)) return
  const cell = target.closest('td,th')
  const table = cell?.closest('table')
  if (!(cell instanceof HTMLTableCellElement) || !table) return
  const hit = editor.nodeFromDOM(cell)
  if (!hit) return
  return {
    cell,
    pos: hit.pos,
    rect: cell.getBoundingClientRect(),
    table: table.getBoundingClientRect(),
  }
}

interface Action {
  label: string
  id: string
  run: Command.Pure
  active?: boolean
  danger?: boolean
}

function tableActions(editor: Wordgard, axis: TableAxis) {
  const column = axis === 'column'
  const actions: Action[] = column
    ? [
        { label: 'Insert Left', id: 'insert-left', run: addTableColumnBefore },
        { label: 'Insert Right', id: 'insert-right', run: addTableColumnAfter },
      ]
    : [
        { label: 'Insert Above', id: 'insert-above', run: addTableRowAbove },
        { label: 'Insert Below', id: 'insert-below', run: addTableRowBelow },
      ]
  if (column) {
    const current = getTableColumnAlign(editor.state)
    for (const align of ['left', 'center', 'right'] as const) {
      const active = current === align
      actions.push({
        label: 'Align ' + align[0].toUpperCase() + align.slice(1),
        id: 'align-' + align,
        active,
        run: (target) => setTableColumnAlign(target, active ? null : align),
      })
    }
  }
  actions.push(
    { label: 'Clear Contents', id: 'clear-' + axis, run: deleteCellSelection },
    {
      label: column ? 'Delete Column' : 'Delete Row',
      id: 'delete-' + axis,
      run: column ? deleteTableColumn : deleteTableRow,
    },
    { label: 'Delete Table', id: 'delete-table-' + axis, run: deleteTable, danger: true },
  )
  return actions
}

interface DropTarget {
  to: number
  left: number
  top: number
  width: number
  height: number
}

export function TableHandle() {
  const editor = useEditor()
  const collisionBoundary = use(CollisionBoundaryContext)
  const {
    ref: handlesRef,
    position: hit,
    show: setHit,
    hide: hideHandles,
    visible,
  } = useHandlePosition<CellHit>()
  const [open, setOpen] = useState<TableAxis>()
  const [drag, setDrag] = useState<TableAxis>()
  const [indicator, setIndicator] = useState<DropTarget>()
  const firstItemRef = useRef<HTMLDivElement>(null)
  const extension = useMemo(() => {
    return Wordgard.transactionListener.of((transactions) => {
      if (transactions.some((transaction) => transaction.docChanged)) {
        hideHandles()
        setOpen(undefined)
      }
    })
  }, [hideHandles])
  useExtension(extension)
  useLayoutEffect(() => {
    const document = editor.dom.ownerDocument
    function move(event: MouseEvent) {
      if (
        open ||
        drag ||
        (event.target instanceof Element && handlesRef.current?.contains(event.target))
      )
        return
      const next = hitCell(editor, event.target)
      if (!next) return hideHandles()
      setHit((previous) => (previous?.cell === next?.cell ? previous : next))
    }
    function close() {
      if (!drag && !open) hideHandles()
    }
    document.addEventListener('mousemove', move)
    document.addEventListener('scroll', close, { capture: true })
    editor.dom.addEventListener('keydown', close, { capture: true })
    return () => {
      document.removeEventListener('mousemove', move)
      document.removeEventListener('scroll', close, true)
      editor.dom.removeEventListener('keydown', close, true)
    }
  }, [editor, open, drag, handlesRef, hideHandles, setHit])
  useLayoutEffect(() => {
    if (!drag || !hit) return
    const document = editor.dom.ownerDocument
    const source = tableAtCell(editor.state.doc, hit.pos)
    if (!source) return
    function target(event: DragEvent) {
      const hovered = hitCell(editor, event.target)
      if (!hovered || !source) return
      const destination = tableAtCell(editor.state.doc, hovered.pos)
      if (!destination || destination.table.before !== source.table.before) return
      const column = drag === 'column'
      const index = column ? destination.rect.startCol : destination.rect.startRow
      const origin = column ? source.rect.startCol : source.rect.startRow
      const { rect, table } = hovered
      const after = column
        ? event.clientX > rect.left + rect.width / 2
        : event.clientY > rect.top + rect.height / 2
      const to = index + Number(after) - Number(index > origin || (index === origin && after))
      if (to === origin) return
      return {
        to,
        left: column ? (after ? rect.right : rect.left) - 1 : table.left,
        top: column ? table.top : (after ? rect.bottom : rect.top) - 1,
        width: column ? 2 : table.width,
        height: column ? table.height : 2,
      }
    }
    function over(event: DragEvent) {
      const next = target(event)
      setIndicator(next)
      event.preventDefault()
      event.stopPropagation()
      if (event.dataTransfer) event.dataTransfer.dropEffect = next ? 'move' : 'none'
    }
    function drop(event: DragEvent) {
      event.preventDefault()
      event.stopPropagation()
      const next = target(event)
      if (next && drag) Command.dispatch(editor, moveTableAxis, { axis: drag, to: next.to })
      setDrag(undefined)
      setIndicator(undefined)
    }
    document.addEventListener('dragover', over, { capture: true })
    document.addEventListener('drop', drop, { capture: true })
    return () => {
      document.removeEventListener('dragover', over, true)
      document.removeEventListener('drop', drop, true)
    }
  }, [editor, drag, hit])
  if (!hit) return null
  return (
    <div ref={handlesRef} inert={!visible}>
      {(['column', 'row'] as const).map((axis) => {
        const column = axis === 'column'
        const select = () => {
          return Command.dispatch(editor, column ? selectTableColumn : selectTableRow, hit.pos)
        }
        const top = Math.max(
          0,
          column ? hit.table.top - 21 : hit.rect.top + hit.rect.height / 2 - 11,
        )
        const left = Math.max(
          0,
          column ? hit.rect.left + hit.rect.width / 2 - 11 : hit.table.left - 21,
        )
        return (
          <div
            key={axis}
            className={styles.Positioner}
            style={{
              transform: 'translate(' + Math.round(left) + 'px, ' + Math.round(top) + 'px)',
              transition: open ? 'none' : undefined,
            }}
          >
            <div
              className={column ? styles.ColumnPopup : styles.RowPopup}
              data-state={visible ? 'open' : 'closed'}
            >
              <Menu.Root
                modal={false}
                onOpenChangeComplete={(visible) => {
                  if (visible) firstItemRef.current?.focus()
                }}
                open={open === axis}
                onOpenChange={(value) => {
                  if (value && !drag && select()) setOpen(axis)
                  else setOpen(undefined)
                }}
              >
                <Menu.Trigger
                  className={styles.Trigger}
                  data-testid={'table-handle-' + axis}
                  aria-label={column ? 'Column actions' : 'Row actions'}
                  draggable
                  onDragStart={(event) => {
                    if (!select()) {
                      event.preventDefault()
                      return
                    }
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', axis)
                    event.dataTransfer.setDragImage(
                      column ? hit.cell : (hit.cell.parentElement ?? hit.cell),
                      0,
                      0,
                    )
                    setOpen(undefined)
                    setDrag(axis)
                  }}
                  onDragEnd={() => {
                    setDrag(undefined)
                    setIndicator(undefined)
                  }}
                >
                  <Icon name={column ? 'grip-horizontal' : 'grip-vertical'} />
                </Menu.Trigger>
                {open === axis && (
                  <Menu.Portal>
                    <Menu.Positioner
                      className={styles.MenuPositioner}
                      sideOffset={6}
                      align="start"
                      collisionBoundary={collisionBoundary}
                    >
                      <Menu.Popup
                        className={styles.MenuPopup}
                        data-testid={'table-handle-' + axis + '-menu'}
                        finalFocus={false}
                      >
                        {tableActions(editor, axis).map((action, index) => (
                          <Menu.Item
                            ref={index === 0 ? firstItemRef : undefined}
                            key={action.id}
                            className={styles.MenuItem}
                            data-testid={'table-' + action.id}
                            data-danger={action.danger ? '' : undefined}
                            data-active={action.active ? '' : undefined}
                            onClick={() => {
                              Command.dispatch(editor, action.run)
                              editor.focus()
                            }}
                          >
                            <span>{action.label}</span>
                            {action.active && <Icon name="check" />}
                            {action.run === deleteCellSelection && <kbd>Del</kbd>}
                          </Menu.Item>
                        ))}
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                )}
              </Menu.Root>
            </div>
          </div>
        )
      })}
      {indicator && (
        <div
          data-testid="table-drop-indicator"
          style={{
            position: 'fixed',
            pointerEvents: 'none',
            zIndex: 50,
            left: indicator.left,
            top: indicator.top,
            width: indicator.width,
            height: indicator.height,
            background: 'var(--meowdown-accent, Highlight)',
          }}
        />
      )}
    </div>
  )
}
