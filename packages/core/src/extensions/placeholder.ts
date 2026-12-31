import { placeholder as wgPlaceholder } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import type { PlaceholderOptions } from './editor-config-types.ts'

export type { PlaceholderOptions }

export function definePlaceholder(options: PlaceholderOptions): GardState.Extension {
  return wgPlaceholder({
    content: (state) => {
      const value =
        typeof options.placeholder === 'function' ? options.placeholder(state) : options.placeholder
      return value || null
    },
  })
}
