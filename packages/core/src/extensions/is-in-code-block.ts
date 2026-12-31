import { Node } from 'wordgard/doc'
import type { GardState } from 'wordgard/state'

export function isInCodeBlock(state: GardState): boolean {
  const { from, to } = state.sel
  return from.parent.type.hasRole(Node.Role.Code) || to.parent.type.hasRole(Node.Role.Code)
}
