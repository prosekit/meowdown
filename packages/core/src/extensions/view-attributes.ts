import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

export function defineViewAttributes(
  getAttributes: (state: GardState) => Record<string, string>,
): GardState.Extension {
  return Wordgard.contentAttributes.derive(getAttributes)
}
