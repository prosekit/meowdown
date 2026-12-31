import type { Command } from 'wordgard/command'
import type { Wordgard } from 'wordgard/editor'

export function executeCommand(wg: Wordgard, command: Command): boolean {
  const result = command(wg, null)
  if (typeof result === 'boolean') return result
  wg.dispatch(result)
  return true
}
