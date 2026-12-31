import { Wordgard } from 'wordgard/editor'
import { GardState } from 'wordgard/state'

export function defineReadonly(getReadonly: (state: GardState) => boolean): GardState.Extension {
  return [
    GardState.readOnly.derive(getReadonly),
    Wordgard.editable.derive((state) => !getReadonly(state)),
  ]
}
