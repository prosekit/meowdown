import type { Plot } from 'wordgard/doc'
import { InputRule } from 'wordgard/editor'
import { history } from 'wordgard/history'
import type { GardState } from 'wordgard/state'

import { createCodeBlockTag } from './code-block-tag.ts'
import { getEditorConfig } from './editor-config.ts'
import type { CodeBlockFenceStyle } from './node-attrs.ts'

function defineFenceInputRule(
  expression: RegExp,
  fenceStyle: CodeBlockFenceStyle | null,
): GardState.Extension {
  return InputRule.define({
    expr: expression,
    apply: (state, match) => {
      if (getEditorConfig(state).singleParagraph) return null
      const { from, to } = match[0]
      const block = from.parent
      const tag: Plot.Tag = createCodeBlockTag({ language: match[1]?.text, fenceStyle })
      if (!block.parent || !state.schema.canContain(block.parent.type, tag.type)) return null
      return {
        changes: { from: block.before, to: to.pos, insert: [tag] },
        annotations: history.isolate.of(true),
      }
    },
  }).extension
}

/**
 * Turn a textblock into a code block when a space follows a typed fence.
 */
export function defineCodeBlockInputRules(): GardState.Extension {
  return [defineFenceInputRule(/^```(\S*)\s$/, null), defineFenceInputRule(/^~~~(\S*)\s$/, 'tilde')]
}
