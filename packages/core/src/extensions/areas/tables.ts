import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { setTableColumnAlign } from '../table-column-align.ts'
import {
  addTableColumnAfter,
  addTableColumnBefore,
  addTableRowAbove,
  addTableRowBelow,
  deleteCellSelection,
  deleteTable,
  deleteTableColumn,
  deleteTableRow,
  exitTable,
  insertTable,
  mergeTableCells,
  moveTableColumn,
  moveTableRow,
  selectTable,
  selectTableCell,
  selectTableColumn,
  selectTableRow,
  splitTableCell,
} from '../table-commands.ts'
import { defineTable } from '../table.ts'

/**
 * The commands of this area, by name.
 */
export const tablesCommands = {
  insertTable,
  exitTable,

  selectTable,
  selectTableCell,
  selectTableColumn,
  selectTableRow,

  addTableColumnBefore,
  addTableColumnAfter,
  addTableRowAbove,
  addTableRowBelow,

  deleteTable,
  deleteTableColumn,
  deleteTableRow,
  deleteCellSelection,

  mergeTableCells,
  splitTableCell,

  moveTableRow,
  moveTableColumn,

  setTableColumnAlign,
} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineTablesArea(): GardState.Extension {
  return defineTable()
}
