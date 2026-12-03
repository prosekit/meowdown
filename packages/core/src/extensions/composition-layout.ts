import { definePlugin, isWebKit, type PlainExtension } from '@prosekit/core'
import { Plugin, PluginKey } from '@prosekit/pm/state'

const key = new PluginKey('meowdown-composition-layout')

// After each composition update, WebKit finds the composition text node
// through the layout. A view update during that update leaves the layout
// stale, and WebKit then ends the composition with its text selected.
// https://github.com/prosekit/meowdown/issues/795
function createCompositionLayoutPlugin(): Plugin {
  return new Plugin({
    key,
    view: () => ({
      update: (view) => {
        if (isWebKit && view.composing) void view.dom.offsetHeight
      },
    }),
  })
}

export function defineCompositionLayout(): PlainExtension {
  return definePlugin(createCompositionLayoutPlugin)
}
