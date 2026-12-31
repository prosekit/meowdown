import { autoJoinBlocks, findWrappable, wrapBlockRange } from 'wordgard/command'
import { Plot, type ChangeSet, type Pos } from 'wordgard/doc'
import { InputRule } from 'wordgard/editor'
import { GardSelection, type GardState, type Transaction } from 'wordgard/state'

import { getEditorConfig } from './editor-config.ts'

/**
 * An input rule whose match turns the textblock into, or wraps it in, a block
 * node. In a single paragraph the match is left as typed text: there is no
 * block for it to open.
 */
export function defineBlockInputRule(
  regex: RegExp,
  handler: (state: GardState, match: InputRule.MatchArray) => Transaction.Spec | null,
): GardState.Extension {
  return InputRule.define({
    expr: regex,
    apply: (state, match) => {
      if (getEditorConfig(state).singleParagraph) return null
      const spec = handler(state, match)
      return spec && { scrollIntoView: true, ...spec }
    },
  }).extension
}

/**
 * Change `block` to `tag` and delete its content before `to`.
 */
function replaceTextblockStart(
  state: GardState,
  block: Pos.Plot,
  to: number,
  tag: Plot.Tag,
): Transaction.Spec | null {
  if (!block.parent || !state.schema.canContain(block.parent.type, tag.type)) return null
  return {
    changes: { from: block.before, to, insert: [tag] },
    selection: GardSelection.cursor(block.start),
    scrollIntoView: true,
  }
}

/**
 * Delete the matched text and change the textblock to `getTag(match)`.
 */
export function defineTextblockInputRule(
  regex: RegExp,
  getTag: (match: InputRule.MatchArray) => Plot.Tag,
): GardState.Extension {
  return defineBlockInputRule(regex, (state, match) => {
    const { from, to } = match[0]
    return replaceTextblockStart(state, from.parent, to.pos, getTag(match))
  })
}

/**
 * Delete the matched text and wrap the textblock in `getTag(match)`. The new
 * wrapper joins a preceding sibling of the same type.
 */
export function defineWrappingInputRule(
  regex: RegExp,
  getTag: (match: InputRule.MatchArray) => Plot.Tag,
): GardState.Extension {
  return defineBlockInputRule(regex, (state, match) => {
    const { from, to } = match[0]
    const tag = getTag(match)
    const range = findWrappable(from, from, tag)
    if (!range) return null
    const before = range.from.nodeBefore
    const changes: ChangeSet.Spec[] = [{ from: from.pos, to: to.pos, insert: [] }]
    if (before?.isPlot && before.type === tag.type) {
      // Move the end of the preceding wrapper past the textblock.
      changes.push([
        { from: range.from.pos - 1, to: range.from.pos },
        { from: range.to.pos, insert: [Plot.End] },
      ])
    } else {
      changes.push(wrapBlockRange(range, tag))
    }
    return autoJoinBlocks(state, { changes: { merge: changes } })
  })
}
