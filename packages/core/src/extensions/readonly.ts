import { returnTrue } from '@ocavue/utils'
import { Wordgard } from 'wordgard/editor'
import { GardState } from 'wordgard/state'

// `Wordgard.editable` and `GardState.readOnly` only use their first value. This
// facet makes the editor read-only when any of its sources says so.
const readonlyFacet: GardState.Facet<boolean, boolean> = /* @__PURE__ */ GardState.Facet.define<
  boolean,
  boolean
>({
  name: 'meowdown-readonly',
  combine: (values) => values.includes(true),
  enables: (self) => [
    GardState.prec.highest(Wordgard.editable.derive((state) => !state.facet(self))),
    GardState.prec.highest(GardState.readOnly.derive((state) => state.facet(self))),
  ],
})

export function defineReadonly(
  getReadonly: (state: GardState) => boolean = returnTrue,
): GardState.Extension {
  return readonlyFacet.derive(getReadonly)
}
