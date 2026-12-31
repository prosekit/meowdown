import { Decoration } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { getCaretCodeBlock } from './code-block-commands.ts'

/**
 * On the code block that holds the caret.
 */
const hidePreviewDecoration = /* @__PURE__ */ Decoration.Point.attributes({
  'data-code-block-preview': 'hidden',
})

/**
 * Decorate the code block that holds the selection anchor, so that a code block
 * view can hide its preview while the user edits the source. The element of
 * that code block has the attribute `data-code-block-preview="hidden"`. Use
 * {@link isCodeBlockPreviewHiddenDecoration} to find the decoration.
 */
export function defineCodeBlockPreviewPlugin(): GardState.Extension {
  return Decoration.Point.source.of((state) => {
    const codeBlock = getCaretCodeBlock(state)
    if (!codeBlock) return Decoration.Point.none
    return Decoration.Point.set([[hidePreviewDecoration, codeBlock.before]])
  })
}

/**
 * Whether the decoration hides the preview of the code block that it decorates.
 */
export function isCodeBlockPreviewHiddenDecoration(decoration: Decoration.Point): boolean {
  return decoration === hidePreviewDecoration
}
