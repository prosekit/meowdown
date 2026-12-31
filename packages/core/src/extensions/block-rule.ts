import { InputRule, type Wordgard } from 'wordgard/editor'
import { Node, type Pos } from 'wordgard/doc'
import type { GardState, Transaction } from 'wordgard/state'

import { defineKeymap, Priority, withPriority } from '../editor.ts'
import { getPlotText } from '../schema/index.ts'

import { isSingleParagraph } from './single-paragraph.ts'

export type BlockInputRuleHandler = (
  state: GardState,
  match: InputRule.MatchArray,
) => Transaction.Spec | null

export interface BlockEnterRuleOptions {
  regex: RegExp
  apply: (state: GardState, match: RegExpMatchArray, block: Pos.Plot) => Transaction.Spec | null
}

/**
 * An input rule whose match turns the textblock into, or wraps it in, a block
 * node. In a single paragraph the match is left as typed text: there is no
 * block for it to open.
 */
export function defineBlockInputRule(
  regex: RegExp,
  handler: BlockInputRuleHandler,
): GardState.Extension {
  return InputRule.define({
    expr: regex,
    apply: (state, match) => (isSingleParagraph(state) ? null : handler(state, match)),
  }).extension
}

/**
 * An enter rule whose match turns the textblock into a block node. In a single
 * paragraph the match is left as typed text, like {@link defineBlockInputRule}.
 */
export function defineBlockEnterRule(options: BlockEnterRuleOptions): GardState.Extension {
  return withPriority(
    defineKeymap({
      Enter: (wg: Wordgard) => {
        const { state } = wg
        if (isSingleParagraph(state)) return false
        if (!state.selection.isCursor) return false
        const pos = state.sel.from
        const block = pos.textblockParent
        if (!block || block.type.hasRole(Node.Role.Code)) return false
        if (pos.pos !== block.end) return false
        const text = getPlotText(block.node)
        const match = options.regex.exec(text)
        if (!match) return false
        const spec = options.apply(state, match, block)
        return spec ?? false
      },
    }),
    Priority.high,
  )
}
