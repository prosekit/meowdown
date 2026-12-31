import { GardState } from 'wordgard/state'

/**
 * The precedence levels of an extension. A higher level runs first.
 */
export const Priority = {
  lowest: 0,
  low: 1,
  default: 2,
  high: 3,
  highest: 4,
} as const

/**
 * A precedence level of an extension.
 */
export type Priority = (typeof Priority)[keyof typeof Priority]

/**
 * Give an extension a precedence level.
 */
export function withPriority(
  extension: GardState.Extension,
  priority: Priority,
): GardState.Extension {
  switch (priority) {
    case Priority.lowest:
      return GardState.prec.lowest(extension)
    case Priority.low:
      return GardState.prec.low(extension)
    case Priority.default:
      return GardState.prec.default(extension)
    case Priority.high:
      return GardState.prec.high(extension)
    case Priority.highest:
      return GardState.prec.highest(extension)
  }
}
