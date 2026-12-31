import { InputRule } from 'wordgard/editor'
import { history } from 'wordgard/history'
import type { GardState } from 'wordgard/state'

import { getEditorConfig } from './editor-config.ts'
import { isBlockContainer, isListNode, ListTransform } from './list-transform.ts'
import type { MeowdownListAttrs } from './node-attrs.ts'

// A marker opens a list item; in a single paragraph it stays typed text.
function defineListInputRule(
  expr: RegExp,
  getAttrs: (match: InputRule.MatchArray) => MeowdownListAttrs,
): GardState.Extension {
  return InputRule.define({
    expr,
    apply: (state, match) => {
      if (getEditorConfig(state).singleParagraph) return null
      const { from, to } = match[0]
      const container = from.parent.parent
      if (!container || !isBlockContainer(container.node)) return null

      const attrs = getAttrs(match)
      const transform = new ListTransform(state)
      transform.change({ from: from.pos, to: to.pos })
      if (from.parent.isFirst && isListNode(container.node)) {
        // The block already starts a list item, so the marker changes that item.
        transform.setListAttrs(container.before, attrs)
        const { tag } = transform.doc.resolve(container.start).parent
        if (tag.eq(container.tag)) return null
      } else {
        const { before, after } = transform.doc.resolve(from.pos).parent
        transform.wrap(before, after, attrs)
      }
      return transform.toSpec({ annotations: history.isolate.of('after') })
    },
  }).extension
}

export function defineListInputRules(): GardState.Extension {
  return [
    // `- ` or `* ` opens a bullet list.
    defineListInputRule(/^\s?[*-]\s$/, () => ({ kind: 'bullet', collapsed: false })),
    // `1. ` opens an ordered list; a number above 1 becomes the start order.
    defineListInputRule(/^\s?(\d{1,9})\.\s$/, (match) => {
      const order = Number.parseInt(match[1]?.text ?? '', 10)
      return { kind: 'ordered', collapsed: false, order: order >= 2 ? order : null }
    }),
    // `[ ] ` or `[x] ` opens a square checkbox task.
    defineListInputRule(/^\s?\[([\sX]?)\]\s$/i, (match) => {
      const checked = match[1]?.text.toLowerCase() === 'x'
      return { kind: 'task', checked, collapsed: false }
    }),
    // `+ ` at the start of a block wraps it into an unchecked circle checkbox task.
    defineListInputRule(/^\s?\+\s$/, () => ({
      kind: 'task',
      marker: '+',
      checked: false,
      collapsed: false,
    })),
  ]
}
