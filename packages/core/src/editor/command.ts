import type { Command } from 'wordgard/command'
import type { Wordgard } from 'wordgard/editor'
import type { GardState, Transaction } from 'wordgard/state'

import { executeCommand } from '../utils/execute-command.ts'

export type DispatchTransaction = (transaction: Transaction | Transaction.Spec) => void

/**
 * A command reads `state`. When `dispatch` is given and the command applies, it
 * dispatches its effect. It returns whether it applies. `view` is present only
 * for a mounted editor.
 */
export type EditorCommand = (
  state: GardState,
  dispatch?: DispatchTransaction,
  view?: Wordgard,
) => boolean

/**
 * Run the first command that applies.
 */
export function chainCommands(...commands: EditorCommand[]): EditorCommand {
  return (state, dispatch, view) => {
    return commands.some((command) => command(state, dispatch, view))
  }
}

/**
 * Adapt an {@link EditorCommand} for a Wordgard key binding or command handler.
 */
export function toWordgardCommand(command: EditorCommand): Command {
  return (view) => executeCommand(view, command)
}

/**
 * Adapt a Wordgard command. Without a view, the command sees only the state.
 */
export function fromWordgardCommand(command: Command): EditorCommand {
  return (state, dispatch, view) => {
    if (view && dispatch && view.state === state) {
      const result = command(view, null)
      if (typeof result === 'boolean') return result
      dispatch(result)
      return true
    }
    let applied = false
    const target = {
      state,
      dispatch: (transaction: Transaction | Transaction.Spec) => {
        applied = true
        dispatch?.(transaction)
      },
    }
    // A state-only target serves every command that reads the state and
    // returns or dispatches a transaction.
    const result = command(target as Wordgard, null)
    if (typeof result === 'boolean') return result || applied
    dispatch?.(result)
    return true
  }
}

export type CommandCreator = (...args: never[]) => EditorCommand

/**
 * A command bound to an editor. Call it to run the command. `canExec` reports
 * whether the command applies, without changing the editor.
 */
export interface CommandAction<Args extends unknown[] = []> {
  (...args: Args): boolean
  canExec: (...args: Args) => boolean
}

export type CommandActions<Creators extends Record<string, CommandCreator>> = {
  [Name in keyof Creators]: CommandAction<Parameters<Creators[Name]>>
}
