import type { Plot } from 'wordgard/doc'
import { Decoration } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { isNodeOfType } from './node-names.ts'

export interface PlaceholderOptions {
  /**
   * The placeholder to use. It can be a static string or a function that
   * receives the current editor state and returns a string.
   */
  placeholder: string | ((state: GardState) => string)

  /**
   * By default, the placeholder text will be shown whenever the current text
   * cursor is in an empty textblock and it's not inside a code block or a
   * table.
   *
   * If you only want to show the placeholder when the whole doc is empty, you
   * can set this option to 'doc'.
   *
   * You can also pass a function that receives the current editor state and
   * returns a boolean value to determine whether the placeholder should be
   * shown.
   *
   * @default 'block'
   */
  strategy?: 'doc' | 'block' | ((state: GardState) => boolean)
}

function isInProse(state: GardState): boolean {
  return !state.sel.anchor.matchingParent((plot) => {
    return isNodeOfType(plot, 'codeBlock') || isNodeOfType(plot, 'table')
  })
}

function isDocEmpty(doc: Plot.Doc): boolean {
  const { content } = doc
  if (content.length === 0) return true
  return content.length === 1 && content[0].isPlot && content[0].contentLength === 0
}

function shouldShowPlaceholder(
  state: GardState,
  strategy: PlaceholderOptions['strategy'],
): boolean {
  if (typeof strategy === 'function') return strategy(state)
  if (strategy === 'doc' && !isDocEmpty(state.doc)) return false
  return isInProse(state)
}

/**
 * Add a placeholder text to the editor when the current block or document is
 * empty.
 */
export function definePlaceholder(options: PlaceholderOptions): GardState.Extension {
  const { placeholder, strategy } = options
  return Decoration.Point.source.of((state) => {
    if (!state.selection.isCursor) return Decoration.Point.none
    const textblock = state.sel.anchor.textblockParent
    if (!textblock || textblock.node.contentLength > 0) return Decoration.Point.none
    if (!shouldShowPlaceholder(state, strategy)) return Decoration.Point.none

    const text = typeof placeholder === 'function' ? placeholder(state) : placeholder
    if (!text) return Decoration.Point.none
    const decoration = Decoration.Point.attributes({
      class: 'prosekit-placeholder',
      'data-placeholder': text,
    })
    return Decoration.Point.set([[decoration, textblock.before]])
  })
}
