import { Decoration, Widget } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import type { PlaceholderOptions } from './editor-config-types.ts'

export type { PlaceholderOptions }

const PlaceholderWidget = Widget.define<string>({
  render(text) {
    const elt = document.createElement('wg-placeholder')
    elt.textContent = text
    return elt
  },
})

export function definePlaceholder(options: PlaceholderOptions): GardState.Extension {
  return Decoration.Point.source.of((state) => {
    const text =
      typeof options.placeholder === 'function' ? options.placeholder(state) : options.placeholder
    if (!text) return Decoration.Point.none
    if (state.doc.length === 2 && state.doc.content[0]?.isPlot) {
      return Decoration.Point.set([
        [Decoration.Point.widget(PlaceholderWidget.of(text), { side: 1 }), 1],
      ])
    }
    return Decoration.Point.none
  })
}
