import { Plot, type Leaf, type Node, type Pos } from 'wordgard/doc'
import type { InputRule } from 'wordgard/editor'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'

import { defineBlockInputRule } from './block-rule.ts'
import type { MeowdownHorizontalRuleAttrs } from './node-attrs.ts'
import { HorizontalRule, Paragraph } from './schema.ts'
import { findTable } from './table-utils.ts'

export type { MeowdownHorizontalRuleAttrs } from './node-attrs.ts'

function createHorizontalRule(): Leaf {
  return HorizontalRule.of({ marker: null })
}

/**
 * The outermost ancestor of `block` that holds nothing but `block` and that a
 * horizontal rule can replace.
 */
function findReplaceable(state: GardState, block: Pos.Plot): Pos.Plot {
  let target = block
  for (let plot = block.parent; plot?.parent; plot = plot.parent) {
    if (plot.content.length > 1 || plot.type.isolating) break
    if (state.schema.canContain(plot.parent.type, HorizontalRule)) target = plot
  }
  return target
}

/**
 * Turn typed `---` into a horizontal rule. An ancestor that would be left empty
 * (e.g. an empty list item) gives way to the rule instead of wrapping it.
 */
function applyHorizontalRule(
  state: GardState,
  match: InputRule.MatchArray,
): Transaction.Spec | null {
  const { from, to } = match[0]
  const block = from.parent
  if (!block.parent || !state.schema.canContain(block.parent.type, HorizontalRule)) return null

  if (to.pos < block.end) {
    return {
      changes: { from: block.before, to: to.pos, insert: [createHorizontalRule(), block.tag] },
      selection: GardSelection.cursor(block.before + 2),
    }
  }

  const target = findReplaceable(state, block)
  const insert: Node[] = [createHorizontalRule()]
  // When no block follows the rule, append one to hold the caret.
  if (target.isLast) insert.push(Paragraph.create())
  return {
    changes: { from: target.before, to: target.after, insert },
    selection: (context) => GardSelection.near(context, target.before + 1, 1, 1),
  }
}

/**
 * Insert a horizontal rule at the selection anchor. It splits a textblock when
 * the anchor is in the middle of its text, and replaces an empty one. In a
 * table it applies but changes nothing.
 */
export function insertHorizontalRule(): EditorCommand {
  return (state, dispatch) => {
    const { anchor } = state.sel
    if (findTable(anchor)) return true
    const { schema } = state
    const rule = createHorizontalRule()
    const block = anchor.textblockParent

    let from = anchor.pos
    let to = from
    let insert: Array<Node | Plot.Tag | typeof Plot.End> = [rule]
    if (block?.parent && schema.canContain(block.parent.type, HorizontalRule)) {
      const isAtStart = from === block.start
      const isAtEnd = from === block.end
      if (isAtStart && isAtEnd) {
        from = block.before
        to = block.after
      } else if (isAtStart) {
        from = to = block.before
      } else if (isAtEnd) {
        from = to = block.after
      } else {
        insert = [Plot.End, rule, block.tag]
      }
    } else {
      let container = anchor.parent
      while (!schema.canContain(container.type, HorizontalRule)) {
        if (!container.parent) return false
        from = to = container.after
        container = container.parent
      }
    }

    dispatch?.({
      changes: { from, to, insert },
      selection: (context, changes) => {
        const position = changes.findInserted((token) => token === rule) ?? from
        // Without a block after the rule, the rule itself takes the selection.
        return context.doc.resolve(position + 1).nodeAfter
          ? GardSelection.near(context, position + 1, 1, 1)
          : GardSelection.node(position, rule)
      },
      scrollIntoView: true,
      userEvent: 'insert',
    })
    return true
  }
}

/**
 * Read a rule from the editor's own wrapper `<div>`, which carries the marker,
 * or from a foreign `<hr>`.
 */
function defineHorizontalRuleParseRules(): GardState.Extension {
  return [
    GardState.parseRule.of({
      selector: 'div.prosekit-horizontal-rule, div[data-hr-marker]',
      tag: HorizontalRule,
      readElement: (element): MeowdownHorizontalRuleAttrs => ({
        marker: element.getAttribute('data-hr-marker'),
      }),
    }),
    GardState.parseRule.of({ selector: 'hr', tag: createHorizontalRule() }),
  ]
}

export function defineMeowdownHorizontalRule(): GardState.Extension {
  return [defineBlockInputRule(/^---$/, applyHorizontalRule), defineHorizontalRuleParseRules()]
}
