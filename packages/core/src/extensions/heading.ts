import { setTextblockType, type Command } from 'wordgard/command'
import { Node } from 'wordgard/doc'
import { history } from 'wordgard/history'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { defineKeymap, union } from '../editor.ts'
import { MeowdownHeading, MeowdownParagraph, type MeowdownHeadingParam } from '../schema/index.ts'

import { defineBlockInputRule } from './block-rule.ts'

export type MeowdownHeadingAttrs = MeowdownHeadingParam

export function setHeading(level: number): Command.Pure {
  return (target) => {
    const block = target.state.sel.from.textblockParent
    if (block?.type.hasRole(Node.Role.Code)) return false
    const tag = MeowdownHeading.of({
      level: Math.min(6, Math.max(1, level)),
      setextUnderline: null,
      closingHashes: null,
    })
    return setTextblockType(target, tag)
  }
}

export function toggleHeading(level: number): Command.Pure {
  return (target) => {
    const block = target.state.sel.from.textblockParent
    if (!block || block.type.hasRole(Node.Role.Code)) return false
    if (
      block.type === MeowdownHeading &&
      (block.tag.param as MeowdownHeadingParam).level === level
    ) {
      return setTextblockType(target, MeowdownParagraph)
    }
    return setHeading(level)(target, null)
  }
}

const HEADING_INPUT_REGEX = /^(#{1,6})\s$/

function defineHeadingInputRule(): GardState.Extension {
  return defineBlockInputRule(HEADING_INPUT_REGEX, (state, match): Transaction.Spec | null => {
    const hashes = match[1]
    if (!hashes) return null
    const block = match[0].from.textblockParent
    if (!block || block.type !== MeowdownParagraph.type) return null
    if (match[0].from.pos !== block.start) return null

    const level = hashes.text.length
    const tag = MeowdownHeading.of({ level, setextUnderline: null, closingHashes: null })
    if (block.parent && !state.schema.canContain(block.parent.type, MeowdownHeading)) return null

    return {
      changes: [
        { from: block.before, to: block.start, insert: [tag] },
        { from: match[0].from.pos, to: match[0].to.pos },
      ],
      selection: GardSelection.cursor(block.start),
      annotations: history.isolate.of(true),
      scrollIntoView: true,
      userEvent: 'input',
    }
  })
}

function defineHeadingKeymap(): GardState.Extension {
  return defineKeymap({
    'Mod-Alt-1': (wg) => toggleHeading(1)(wg, null),
    'Mod-Alt-2': (wg) => toggleHeading(2)(wg, null),
    'Mod-Alt-3': (wg) => toggleHeading(3)(wg, null),
    'Mod-Alt-4': (wg) => toggleHeading(4)(wg, null),
    'Mod-Alt-5': (wg) => toggleHeading(5)(wg, null),
    'Mod-Alt-6': (wg) => toggleHeading(6)(wg, null),
    Backspace: (wg) => {
      const { state } = wg
      if (!state.selection.isCursor) return false
      const pos = state.sel.from
      const block = pos.textblockParent
      if (!block || block.type !== MeowdownHeading) return false
      if (pos.pos !== block.start) return false
      return setTextblockType(wg, MeowdownParagraph)
    },
  })
}

export function defineHeading(): GardState.Extension {
  return union(
    GardState.schemaElement.of(MeowdownHeading),
    defineHeadingInputRule(),
    defineHeadingKeymap(),
  )
}
