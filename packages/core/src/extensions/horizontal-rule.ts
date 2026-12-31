import type { Command } from 'wordgard/command'
import { history } from 'wordgard/history'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { union } from '../editor.ts'
import {
  MeowdownHorizontalRule,
  MeowdownParagraph,
  type MeowdownHorizontalRuleParam,
} from '../schema/index.ts'

import { defineBlockInputRule } from './block-rule.ts'

export type MeowdownHorizontalRuleAttrs = Partial<MeowdownHorizontalRuleParam>

export function insertHorizontalRule(attrs?: MeowdownHorizontalRuleAttrs): Command.Pure {
  return ({ state }) => {
    const pos = state.sel.from
    const block = pos.textblockParent
    const hr = MeowdownHorizontalRule.of({ marker: attrs?.marker ?? null })
    const para = MeowdownParagraph.create()

    if (block && block.parent && block.node.contentLength === 0) {
      const insertAt = block.before
      return {
        changes: { from: block.before, to: block.after, insert: [hr, para] },
        selection: GardSelection.cursor(insertAt + hr.length + 1),
        scrollIntoView: true,
        userEvent: 'insert',
      }
    }

    const insertPos = block ? block.after : state.sel.to.pos
    return {
      changes: { from: insertPos, to: insertPos, insert: [hr, para] },
      selection: GardSelection.cursor(insertPos + hr.length + 1),
      scrollIntoView: true,
      userEvent: 'insert',
    }
  }
}

const HORIZONTAL_RULE_REGEX = /^(?:---|___|\*\*\*)\s$/

function defineHorizontalRuleInputRule(): GardState.Extension {
  return defineBlockInputRule(HORIZONTAL_RULE_REGEX, (state, match): Transaction.Spec | null => {
    const block = match[0].from.textblockParent
    if (!block || !block.parent) return null
    if (!state.schema.canContain(block.parent.type, MeowdownHorizontalRule)) return null
    if (match[0].from.pos !== block.start || match[0].to.pos !== block.end) return null

    const hr = MeowdownHorizontalRule.of({ marker: null })
    const para = MeowdownParagraph.create()
    const insertAt = block.before
    return {
      changes: { from: block.before, to: block.after, insert: [hr, para] },
      selection: GardSelection.cursor(insertAt + hr.length + 1),
      annotations: history.isolate.of(true),
      scrollIntoView: true,
      userEvent: 'input',
    }
  })
}

export function defineMeowdownHorizontalRule(): GardState.Extension {
  return union(GardState.schemaElement.of(MeowdownHorizontalRule), defineHorizontalRuleInputRule())
}
