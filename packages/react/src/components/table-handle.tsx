import { Menu } from '@base-ui/react/menu'
import {
  addTableColumnAfter,
  addTableColumnBefore,
  addTableRowAfter,
  addTableRowBefore,
  clearTableCells,
  deleteTable,
  deleteTableColumn,
  deleteTableRow,
  getTableColumnAlign,
  setTableColumnAlign,
  Table,
  type TableColumnAlign,
  type TypedEditor,
} from '@meowdown/core'
import { useCallback, useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Wordgard } from 'wordgard/editor'
import { CellSelection, TableMap } from 'wordgard/table'

import {
  canRunCommand,
  runCommand,
  useEditor,
  useEditorDerivedValue,
} from '../context/editor-context.tsx'

import { Icon } from './icon.tsx'
import styles from './table-handle.module.css'

interface ActiveCellInfo {
  cellPos: number
  cellRect: DOMRect
  tablePos: number
  tableRect: DOMRect
}

function findCellInfoFromElement(
  wg: Wordgard,
  cellEl: HTMLTableCellElement,
): ActiveCellInfo | null {
  const tableEl = cellEl.closest('table')
  if (!tableEl || !wg.contentDOM.contains(tableEl)) return null
  const foundCell = wg.nodeFromDOM(cellEl)
  const foundTable = wg.nodeFromDOM(tableEl)
  if (!foundCell || !foundTable) return null
  return {
    cellPos: foundCell.pos,
    cellRect: cellEl.getBoundingClientRect(),
    tablePos: foundTable.pos,
    tableRect: tableEl.getBoundingClientRect(),
  }
}

function selectColumnForCell(editor: TypedEditor, info: ActiveCellInfo): void {
  const tablePlot = editor.state.doc.resolvePlot(info.tablePos)
  if (!tablePlot || tablePlot.type !== Table.type) return
  const map = TableMap.get(tablePlot.node, tablePlot.start)
  const rect = map.cellRect(info.cellPos, false)
  if (!rect) return
  const topCell = map.cellAt(rect.startCol, 0)
  const bottomCell = map.cellAt(rect.startCol, map.height - 1)
  if (topCell == null || bottomCell == null) return
  const sel = CellSelection.create(editor.state.doc, topCell, bottomCell)
  if (sel) {
    editor.dispatch({ selection: sel })
  }
}

function selectRowForCell(editor: TypedEditor, info: ActiveCellInfo): void {
  const tablePlot = editor.state.doc.resolvePlot(info.tablePos)
  if (!tablePlot || tablePlot.type !== Table.type) return
  const map = TableMap.get(tablePlot.node, tablePlot.start)
  const rect = map.cellRect(info.cellPos, false)
  if (!rect) return
  const leftCell = map.cellAt(0, rect.startRow)
  const rightCell = map.cellAt(map.width - 1, rect.startRow)
  if (leftCell == null || rightCell == null) return
  const sel = CellSelection.create(editor.state.doc, leftCell, rightCell)
  if (sel) {
    editor.dispatch({ selection: sel })
  }
}

function TableHandleItem({
  children,
  onSelect,
  testId,
  active = false,
  danger = false,
}: {
  children: ReactNode
  onSelect: VoidFunction
  testId: string
  active?: boolean
  danger?: boolean
}): ReactNode {
  return (
    <Menu.Item
      className={styles.MenuItem}
      onClick={onSelect}
      data-testid={testId}
      data-active={active ? '' : undefined}
      data-danger={danger ? '' : undefined}
    >
      {children}
    </Menu.Item>
  )
}

function getActiveAlign(editor: TypedEditor): TableColumnAlign | undefined {
  return getTableColumnAlign(editor.state)
}

function TableMenuAlignItem({
  label,
  editor,
  align,
  activeAlign,
}: {
  label: string
  editor: TypedEditor
  align: TableColumnAlign
  activeAlign?: TableColumnAlign
}): ReactNode {
  const active = activeAlign === align
  const handler = useCallback(() => {
    runCommand(editor, setTableColumnAlign(active ? null : align))
  }, [editor, align, active])
  return (
    <TableHandleItem testId={`table-align-${align}`} active={active} onSelect={handler}>
      <span>{label}</span>
      {active && <Icon name="check" />}
    </TableHandleItem>
  )
}

function TableColumnMenuItems({ editor }: { editor: TypedEditor }): ReactNode {
  const activeAlign = useEditorDerivedValue(getActiveAlign)
  const canClear = useEditorDerivedValue((ed) => canRunCommand(ed, clearTableCells))

  return (
    <>
      <TableHandleItem
        testId="table-insert-left"
        onSelect={() => runCommand(editor, addTableColumnBefore)}
      >
        <span>Insert Left</span>
      </TableHandleItem>
      <TableHandleItem
        testId="table-insert-right"
        onSelect={() => runCommand(editor, addTableColumnAfter)}
      >
        <span>Insert Right</span>
      </TableHandleItem>
      <TableMenuAlignItem
        align="left"
        label="Align Left"
        editor={editor}
        activeAlign={activeAlign}
      />
      <TableMenuAlignItem
        align="center"
        label="Align Center"
        editor={editor}
        activeAlign={activeAlign}
      />
      <TableMenuAlignItem
        align="right"
        label="Align Right"
        editor={editor}
        activeAlign={activeAlign}
      />
      {canClear && (
        <TableHandleItem
          testId="table-clear-column"
          onSelect={() => runCommand(editor, clearTableCells)}
        >
          <span>Clear Contents</span>
          <kbd>Del</kbd>
        </TableHandleItem>
      )}
      <TableHandleItem
        testId="table-delete-column"
        onSelect={() => runCommand(editor, deleteTableColumn)}
      >
        <span>Delete Column</span>
      </TableHandleItem>
      <TableHandleItem
        testId="table-delete-table-column"
        danger
        onSelect={() => runCommand(editor, deleteTable)}
      >
        <span>Delete Table</span>
      </TableHandleItem>
    </>
  )
}

function TableRowMenuItems({ editor }: { editor: TypedEditor }): ReactNode {
  const canClear = useEditorDerivedValue((ed) => canRunCommand(ed, clearTableCells))

  return (
    <>
      <TableHandleItem
        testId="table-insert-above"
        onSelect={() => runCommand(editor, addTableRowBefore)}
      >
        <span>Insert Above</span>
      </TableHandleItem>
      <TableHandleItem
        testId="table-insert-below"
        onSelect={() => runCommand(editor, addTableRowAfter)}
      >
        <span>Insert Below</span>
      </TableHandleItem>
      {canClear && (
        <TableHandleItem
          testId="table-clear-row"
          onSelect={() => runCommand(editor, clearTableCells)}
        >
          <span>Clear Contents</span>
          <kbd>Del</kbd>
        </TableHandleItem>
      )}
      <TableHandleItem
        testId="table-delete-row"
        onSelect={() => runCommand(editor, deleteTableRow)}
      >
        <span>Delete Row</span>
      </TableHandleItem>
      <TableHandleItem
        testId="table-delete-table-row"
        danger
        onSelect={() => runCommand(editor, deleteTable)}
      >
        <span>Delete Table</span>
      </TableHandleItem>
    </>
  )
}

export function TableHandle(): ReactElement | null {
  const editor = useEditor()
  const [activeCell, setActiveCell] = useState<ActiveCellInfo | null>(null)
  const [colMenuOpen, setColMenuOpen] = useState(false)
  const [rowMenuOpen, setRowMenuOpen] = useState(false)

  useEffect(() => {
    const wg = editor.wg
    if (!wg) return
    const { contentDOM } = wg

    const handleMouseMove = (event: MouseEvent) => {
      if (colMenuOpen || rowMenuOpen) return
      const target = event.target
      if (!(target instanceof Element)) return
      const cell = target.closest('td, th')
      if (cell instanceof HTMLTableCellElement && contentDOM.contains(cell)) {
        const info = findCellInfoFromElement(wg, cell)
        if (info) setActiveCell(info)
      }
    }

    contentDOM.addEventListener('mousemove', handleMouseMove)
    const unsubscribe = editor.onUpdate(() => {
      if (colMenuOpen || rowMenuOpen) return
      const sel = editor.state.selection
      const cellPos = sel instanceof CellSelection ? sel.anchorCell : undefined
      let domNode: Element | null = null
      if (cellPos != null) {
        domNode = wg.nodeDOM(cellPos)
      } else {
        const { node } = wg.domAtPos(sel.from)
        const el = node instanceof Element ? node : node.parentElement
        domNode = el?.closest('td, th') ?? null
      }
      if (domNode instanceof HTMLTableCellElement && contentDOM.contains(domNode)) {
        const info = findCellInfoFromElement(wg, domNode)
        if (info) setActiveCell(info)
      } else {
        setActiveCell(null)
      }
    })

    return () => {
      contentDOM.removeEventListener('mousemove', handleMouseMove)
      unsubscribe()
    }
  }, [editor, colMenuOpen, rowMenuOpen])

  if (!activeCell || typeof document === 'undefined') return null

  return createPortal(
    <>
      <div
        className={styles.Positioner}
        style={{
          position: 'fixed',
          left: `${activeCell.cellRect.left + activeCell.cellRect.width / 2 - 12}px`,
          top: `${activeCell.tableRect.top - 12}px`,
        }}
      >
        <div className={styles.ColumnPopup} data-state="open">
          <Menu.Root
            open={colMenuOpen}
            onOpenChange={(next) => {
              if (next) selectColumnForCell(editor, activeCell)
              setColMenuOpen(next)
            }}
          >
            <Menu.Trigger
              className={styles.Trigger}
              data-testid="table-handle-column"
              onMouseDown={(event) => event.preventDefault()}
            >
              <Icon name="grip-horizontal" />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner className={styles.MenuPositioner} sideOffset={4}>
                <Menu.Popup className={styles.MenuPopup} data-testid="table-handle-column-menu">
                  {colMenuOpen && <TableColumnMenuItems editor={editor} />}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </div>
      </div>

      <div
        className={styles.Positioner}
        style={{
          position: 'fixed',
          left: `${activeCell.tableRect.left - 12}px`,
          top: `${activeCell.cellRect.top + activeCell.cellRect.height / 2 - 12}px`,
        }}
      >
        <div className={styles.RowPopup} data-state="open">
          <Menu.Root
            open={rowMenuOpen}
            onOpenChange={(next) => {
              if (next) selectRowForCell(editor, activeCell)
              setRowMenuOpen(next)
            }}
          >
            <Menu.Trigger
              className={styles.Trigger}
              data-testid="table-handle-row"
              onMouseDown={(event) => event.preventDefault()}
            >
              <Icon name="grip-vertical" />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner className={styles.MenuPositioner} sideOffset={4}>
                <Menu.Popup className={styles.MenuPopup} data-testid="table-handle-row-menu">
                  {rowMenuOpen && <TableRowMenuItems editor={editor} />}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </div>
      </div>
    </>,
    document.body,
  )
}
