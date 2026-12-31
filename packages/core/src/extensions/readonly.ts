import { GardState } from 'wordgard/state'

export function defineReadonly(getReadonly: (state: GardState) => boolean): GardState.Extension {
  return GardState.readOnly.from(getReadonly)
}
