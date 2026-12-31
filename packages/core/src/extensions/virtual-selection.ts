import { returnFalse } from '@ocavue/utils'
import { Decoration, Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, Transaction } from 'wordgard/state'

const setVirtualSelection = /* @__PURE__ */ Transaction.Effect.define<boolean>({
  name: 'meowdown-virtual-selection',
})

const visibleField = /* @__PURE__ */ GardState.Field.define<boolean>({
  name: 'meowdown-virtual-selection',
  create: returnFalse,
  update: (visible, transaction) => {
    for (const effect of transaction.effects) {
      if (effect.is(setVirtualSelection)) visible = effect.value
    }
    return visible
  },
})

const decoration = /* @__PURE__ */ Decoration.Range.wrapper('span', {
  attributes: { class: 'prosekit-virtual-selection' },
  scope: 'inlineatom',
  rank: 90,
})

function getDecorations(state: GardState): Decoration.Range.Set {
  const { selection } = state
  const visible =
    state.field(visibleField) && !selection.empty && selection instanceof GardSelection.Text
  if (!visible) return Decoration.Range.none
  return Decoration.Range.set([[decoration, selection.from, selection.to]])
}

function updateVisible(wg: Wordgard, visible: boolean): void {
  if (!wg.connected || wg.state.field(visibleField) === visible) return
  wg.dispatch({ effects: setVirtualSelection.of(visible) })
}

function isEditablePrimaryPointerEvent(event: PointerEvent): boolean {
  if (!event.isPrimary || event.button !== 0) return false
  const target = event.target
  return target instanceof Element && !target.closest('[contenteditable="false"]')
}

/**
 * Shows the text selection while the focus is outside the editor. The selected
 * inline content is wrapped in a `span.prosekit-virtual-selection`.
 */
export function defineVirtualSelection(): GardState.Extension {
  return [
    visibleField,
    Decoration.Range.source.of(getDecorations),
    Wordgard.domEventObserver('focus', (_event, wg) => updateVisible(wg, false)),
    Wordgard.domEventObserver('blur', (_event, wg) => {
      // The focus moved outside the browser window, which keeps the native selection.
      if (wg.root.activeElement === wg.contentDOM) return
      updateVisible(wg, true)
    }),
    Wordgard.domEventObserver('pointerdown', (event, wg) => {
      if (!wg.state.field(visibleField) || !isEditablePrimaryPointerEvent(event)) return
      // The wrappers must leave the DOM before `mousedown` uses it to place the
      // pointer selection.
      updateVisible(wg, false)
      wg.flush()
    }),
  ]
}
