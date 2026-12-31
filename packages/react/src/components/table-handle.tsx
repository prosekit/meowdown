import { getTableColumnAlign, type TableColumnAlign, type TypedEditor } from '@meowdown/core'
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useState,
  type DragEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Wordgard } from 'wordgard/editor'

import { useEditor, useEditorDerivedValue, useExtension } from '../hooks/use-editor.tsx'
import { useScrolling } from '../hooks/use-scrolling.ts'

import { Icon } from './icon.tsx'
import { TableHandleDragLayer, type TableDrag } from './table-handle-drag.tsx'
import { TableHandleItem, TableHandleMenu } from './table-handle-menu.tsx'
import { TableHandlePositioner } from './table-handle-positioner.tsx'
import {
  findTableHandleCell,
  reduceTableHandle,
  TABLE_HANDLE_IDLE,
  type TableAxis,
  type TableHandleEvent,
} from './table-handle-state.ts'
import styles from './table-handle.module.css'

// Insert Left
function canInsertLeft(editor: TypedEditor): boolean {
  return editor.commands.addTableColumnBefore.canExec()
}
function runInsertLeft(editor: TypedEditor): void {
  editor.commands.addTableColumnBefore()
}
function TableMenuInsertLeft({ editor }: { editor: TypedEditor }): ReactNode {
  const canExec = useEditorDerivedValue(canInsertLeft)
  const handler = useCallback(() => runInsertLeft(editor), [editor])

  return canExec ? (
    <TableHandleItem testId="table-insert-left" onSelect={handler}>
      <span>Insert Left</span>
    </TableHandleItem>
  ) : null
}

// Insert Right
function canInsertRight(editor: TypedEditor): boolean {
  return editor.commands.addTableColumnAfter.canExec()
}
function runInsertRight(editor: TypedEditor): void {
  editor.commands.addTableColumnAfter()
}
function TableMenuInsertRight({ editor }: { editor: TypedEditor }): ReactNode {
  const canExec = useEditorDerivedValue(canInsertRight)
  const handler = useCallback(() => runInsertRight(editor), [editor])

  return canExec ? (
    <TableHandleItem testId="table-insert-right" onSelect={handler}>
      <span>Insert Right</span>
    </TableHandleItem>
  ) : null
}

// Align
function canAlign(editor: TypedEditor): boolean {
  return editor.commands.setTableColumnAlign.canExec('left')
}
function getActiveAlign(editor: TypedEditor): TableColumnAlign | undefined {
  return getTableColumnAlign(editor.state)
}
function runAlign(editor: TypedEditor, align: TableColumnAlign, active: boolean): void {
  // Selecting the current alignment again clears it back to `---`.
  editor.commands.setTableColumnAlign(active ? null : align)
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
  const handler = useCallback(() => runAlign(editor, align, active), [editor, align, active])
  return (
    <TableHandleItem testId={`table-align-${align}`} active={active} onSelect={handler}>
      <span>{label}</span>
      {active && <Icon name="check" />}
    </TableHandleItem>
  )
}
function TableMenuAlignItems({ editor }: { editor: TypedEditor }): ReactNode {
  const activeAlign = useEditorDerivedValue(getActiveAlign)
  return (
    <>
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
    </>
  )
}
function TableMenuAlign({ editor }: { editor: TypedEditor }): ReactNode {
  const canExec = useEditorDerivedValue(canAlign)
  return canExec ? <TableMenuAlignItems editor={editor} /> : null
}

// Clear Contents
function canClearContents(editor: TypedEditor): boolean {
  return editor.commands.deleteCellSelection.canExec()
}
function runClearContents(editor: TypedEditor): void {
  editor.commands.deleteCellSelection()
}
function TableMenuClearContents({
  editor,
  testId,
}: {
  editor: TypedEditor
  testId: string
}): ReactNode {
  const canExec = useEditorDerivedValue(canClearContents)
  const handler = useCallback(() => runClearContents(editor), [editor])

  return canExec ? (
    <TableHandleItem testId={testId} onSelect={handler}>
      <span>Clear Contents</span>
      <kbd>Del</kbd>
    </TableHandleItem>
  ) : null
}

// Delete Column
function canDeleteColumn(editor: TypedEditor): boolean {
  return editor.commands.deleteTableColumn.canExec()
}
function runDeleteColumn(editor: TypedEditor): void {
  editor.commands.deleteTableColumn()
}
function TableMenuDeleteColumn({ editor }: { editor: TypedEditor }): ReactNode {
  const canExec = useEditorDerivedValue(canDeleteColumn)
  const handler = useCallback(() => runDeleteColumn(editor), [editor])

  return canExec ? (
    <TableHandleItem testId="table-delete-column" onSelect={handler}>
      <span>Delete Column</span>
    </TableHandleItem>
  ) : null
}

// Insert Above
function canInsertAbove(editor: TypedEditor): boolean {
  return editor.commands.addTableRowAbove.canExec()
}
function runInsertAbove(editor: TypedEditor): void {
  editor.commands.addTableRowAbove()
}
function TableMenuInsertAbove({ editor }: { editor: TypedEditor }): ReactNode {
  const canExec = useEditorDerivedValue(canInsertAbove)
  const handler = useCallback(() => runInsertAbove(editor), [editor])

  return canExec ? (
    <TableHandleItem testId="table-insert-above" onSelect={handler}>
      <span>Insert Above</span>
    </TableHandleItem>
  ) : null
}

// Insert Below
function canInsertBelow(editor: TypedEditor): boolean {
  return editor.commands.addTableRowBelow.canExec()
}
function runInsertBelow(editor: TypedEditor): void {
  editor.commands.addTableRowBelow()
}
function TableMenuInsertBelow({ editor }: { editor: TypedEditor }): ReactNode {
  const canExec = useEditorDerivedValue(canInsertBelow)
  const handler = useCallback(() => runInsertBelow(editor), [editor])

  return canExec ? (
    <TableHandleItem testId="table-insert-below" onSelect={handler}>
      <span>Insert Below</span>
    </TableHandleItem>
  ) : null
}

// Delete Row
function canDeleteRow(editor: TypedEditor): boolean {
  return editor.commands.deleteTableRow.canExec()
}
function runDeleteRow(editor: TypedEditor): void {
  editor.commands.deleteTableRow()
}
function TableMenuDeleteRow({ editor }: { editor: TypedEditor }): ReactNode {
  const canExec = useEditorDerivedValue(canDeleteRow)
  const handler = useCallback(() => runDeleteRow(editor), [editor])

  return canExec ? (
    <TableHandleItem testId="table-delete-row" onSelect={handler}>
      <span>Delete Row</span>
    </TableHandleItem>
  ) : null
}

// Delete Table
function canDeleteTable(editor: TypedEditor): boolean {
  return editor.commands.deleteTable.canExec()
}
function runDeleteTable(editor: TypedEditor): void {
  editor.commands.deleteTable()
}
function TableMenuDeleteTable({
  editor,
  testId,
}: {
  editor: TypedEditor
  testId: string
}): ReactNode {
  const canExec = useEditorDerivedValue(canDeleteTable)
  const handler = useCallback(() => runDeleteTable(editor), [editor])

  return canExec ? (
    <TableHandleItem testId={testId} danger onSelect={handler}>
      <span>Delete Table</span>
    </TableHandleItem>
  ) : null
}

function TableColumnMenuItems({ editor }: { editor: TypedEditor }): ReactNode {
  return (
    <>
      <TableMenuInsertLeft editor={editor} />
      <TableMenuInsertRight editor={editor} />
      <TableMenuAlign editor={editor} />
      <TableMenuClearContents editor={editor} testId="table-clear-column" />
      <TableMenuDeleteColumn editor={editor} />
      <TableMenuDeleteTable editor={editor} testId="table-delete-table-column" />
    </>
  )
}

function TableRowMenuItems({ editor }: { editor: TypedEditor }): ReactNode {
  return (
    <>
      <TableMenuInsertAbove editor={editor} />
      <TableMenuInsertBelow editor={editor} />
      <TableMenuClearContents editor={editor} testId="table-clear-row" />
      <TableMenuDeleteRow editor={editor} />
      <TableMenuDeleteTable editor={editor} testId="table-delete-table-row" />
    </>
  )
}

function defineTableHandleEvents(dispatch: (event: TableHandleEvent) => void) {
  const updateHover = (event: PointerEvent, view: Wordgard) => {
    dispatch({ type: 'hover', cell: findTableHandleCell(view, event.target) })
  }
  return [
    Wordgard.domEventObserver('pointerover', updateHover),
    // An edit clears the hovered cell under a pointer that stays in it.
    Wordgard.domEventObserver('pointermove', updateHover),
    Wordgard.domEventObserver('keypress', () => dispatch({ type: 'busy', busy: true })),
    Wordgard.domEventObserver('pointerdown', (event) => {
      // A tap shows the handles. No pointer move follows it.
      if (event.pointerType !== 'touch') dispatch({ type: 'busy', busy: true })
    }),
    // The positions of the hovered cell are valid only in its own document.
    Wordgard.transactionListener.of((transactions) => {
      if (transactions.some((transaction) => transaction.docChanged)) {
        dispatch({ type: 'hover', cell: undefined })
      }
    }),
  ]
}

const DRAG_MIME_TYPE = 'application/x-meowdown-table-handle'

const EMPTY_IMAGE_URL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

function createEmptyImage(): HTMLImageElement | undefined {
  if (typeof Image === 'undefined') return
  const image = new Image(1, 1)
  image.src = EMPTY_IMAGE_URL
  return image
}

export function TableHandle(): ReactElement {
  const editor = useEditor()
  const [state, dispatch] = useReducer(reduceTableHandle, TABLE_HANDLE_IDLE)
  const [drag, setDrag] = useState<TableDrag>()
  // A drag image must be loaded before the drag starts.
  const [emptyImage] = useState(createEmptyImage)
  const { shown, openMenu } = state

  const extension = useMemo(() => defineTableHandleEvents(dispatch), [])
  useExtension(extension)

  const scrolling = useScrolling(editor)
  useEffect(() => {
    if (scrolling) dispatch({ type: 'busy', busy: true })
  }, [scrolling])

  useEffect(() => {
    const controller = new AbortController()
    const handlePointerMove = (event: PointerEvent) => {
      if (event.buttons === 0) dispatch({ type: 'busy', busy: false })
    }
    window.addEventListener('pointermove', handlePointerMove, {
      passive: true,
      signal: controller.signal,
    })
    return () => controller.abort()
  }, [])

  const changeColumnMenuOpen = useCallback((open: boolean) => {
    dispatch({ type: 'menu', axis: 'column', open })
  }, [])
  const changeRowMenuOpen = useCallback((open: boolean) => {
    dispatch({ type: 'menu', axis: 'row', open })
  }, [])

  // The commands of the menus act on the selected cells.
  const selectColumn = useCallback(() => {
    if (shown?.doc === editor.state.doc) editor.commands.selectTableColumn({ head: shown.pos })
  }, [editor, shown])
  const selectRow = useCallback(() => {
    if (shown?.doc === editor.state.doc) editor.commands.selectTableRow({ head: shown.pos })
  }, [editor, shown])

  const startDrag = useCallback(
    (axis: TableAxis, event: DragEvent) => {
      const table = shown?.rowAnchor.closest('table')
      if (!table || shown?.doc !== editor.state.doc) {
        event.preventDefault()
        return
      }
      const { dataTransfer, clientX: startX, clientY: startY } = event
      dataTransfer.effectAllowed = 'move'
      dataTransfer.setData(DRAG_MIME_TYPE, axis)
      if (emptyImage) dataTransfer.setDragImage(emptyImage, 0, 0)
      dispatch({ type: 'menu', axis, open: false })
      const from = axis === 'row' ? shown.rowIndex : shown.columnIndex
      setDrag({ axis, from, table, startX, startY })
    },
    [editor, emptyImage, shown],
  )
  const startColumnDrag = useCallback((event: DragEvent) => startDrag('column', event), [startDrag])
  const startRowDrag = useCallback((event: DragEvent) => startDrag('row', event), [startDrag])

  const dragAxis = drag?.axis
  const handleDrop = useCallback(
    (from: number, to: number) => {
      if (dragAxis === 'row') editor.commands.moveTableRow({ from, to })
      else editor.commands.moveTableColumn({ from, to })
    },
    [editor, dragAxis],
  )
  const endDrag = useCallback(() => setDrag(undefined), [])

  return (
    <div className={styles.Layer}>
      {drag && <TableHandleDragLayer drag={drag} onDrop={handleDrop} onEnd={endDrag} />}

      <TableHandlePositioner
        axis="column"
        anchor={shown?.columnAnchor}
        menuOpen={openMenu === 'column'}
      >
        <TableHandleMenu
          icon="grip-horizontal"
          label="Column menu"
          testId="table-handle-column"
          open={openMenu === 'column'}
          onOpenChange={changeColumnMenuOpen}
          onPress={selectColumn}
          onDragStart={startColumnDrag}
        >
          <TableColumnMenuItems editor={editor} />
        </TableHandleMenu>
      </TableHandlePositioner>

      <TableHandlePositioner axis="row" anchor={shown?.rowAnchor} menuOpen={openMenu === 'row'}>
        <TableHandleMenu
          icon="grip-vertical"
          label="Row menu"
          testId="table-handle-row"
          open={openMenu === 'row'}
          onOpenChange={changeRowMenuOpen}
          onPress={selectRow}
          onDragStart={startRowDrag}
        >
          <TableRowMenuItems editor={editor} />
        </TableHandleMenu>
      </TableHandlePositioner>
    </div>
  )
}
