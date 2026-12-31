import type { Wordgard } from 'wordgard/editor'

import type { EditorCommand } from '../editor/command.ts'

export function executeCommand(view: Wordgard, command: EditorCommand): boolean {
  return command(view.state, (transaction) => view.dispatch(transaction), view)
}
