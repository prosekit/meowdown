import { Leaf, Node } from 'wordgard/doc'
import { InputRule } from 'wordgard/editor'
import { history } from 'wordgard/history'
import { GardSelection, GardState, Transaction } from 'wordgard/state'

import { defineKeymap, Priority, union, withPriority } from '../editor.ts'
import { MdCode, getPlotText } from '../schema/index.ts'

type SubstitutionRule = [regexp: RegExp, replacement: string]

const SUBSTITUTION_RULES: SubstitutionRule[] = [
  [/<-/, '←'],
  // `-->` is Markdown's HTML comment closing delimiter.
  [/(?<!-)->/, '→'],
  [/\(c\)/, '©'],
  [/\(r\)/, '®'],
  [/1\/2/, '½'],
  [/\+\/-/, '±'],
  [/!=/, '≠'],
  [/<</, '«'],
  [/>>/, '»'],
  // Keep HTML comment openers and thematic-break markers literal.
  [/(?<!<!)(?<!^(?:-[ \t]*)+)--/, '—'],
]

interface SubstitutionUndoState {
  from: number
  to: number
  before: string
  after: string
}

const setSubstitutionUndoEffect = Transaction.Effect.define<SubstitutionUndoState | null>({
  name: 'meowdown-substitution-undo',
})

const substitutionUndoField = GardState.Field.define<SubstitutionUndoState | null>({
  name: 'meowdown-substitution-undo',
  create: () => null,
  update(previous, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setSubstitutionUndoEffect)) {
        return effect.value
      }
    }
    if (!previous) return null

    const from = tr.changes.mapPos(previous.from, 1)
    const to = tr.changes.mapPos(previous.to, -1)
    const stillImmediatelyAfterReplacement =
      tr.newSelection.empty &&
      tr.newSelection.from === to &&
      from < to &&
      tr.newDoc.textContent({ from, to }) === previous.after
    return stillImmediatelyAfterReplacement ? { ...previous, from, to } : null
  },
})

function isInlineCode(state: GardState, from: number, to: number): boolean {
  let found = false
  state.doc.iterate(from, to, (node) => {
    if (node.isLeaf && MdCode.isInSet(node.marks)) {
      found = true
      return false
    }
    return undefined
  })
  return found
}

function applySubstitution(
  state: GardState,
  from: number,
  to: number,
  rule: SubstitutionRule,
  undoText?: string,
): Transaction.Spec | null {
  if (isInlineCode(state, from, to)) return null

  const [, replacement] = rule
  const text = undoText == null ? replacement : `${replacement} `
  const marks = state.doc.resolve(from).marks()
  const effects =
    undoText != null
      ? [
          setSubstitutionUndoEffect.of({
            from,
            to: from + text.length,
            before: undoText,
            after: text,
          }),
        ]
      : undefined

  return {
    changes: { from, to, insert: [Leaf.text(text, marks)] },
    selection: GardSelection.cursor(from + text.length),
    effects,
    annotations: history.isolate.of(true),
    userEvent: 'input',
  }
}

function defineSubstitutionInputRules(
  enabled?: (state: GardState) => boolean,
): GardState.Extension {
  return union(
    ...SUBSTITUTION_RULES.map((rule) => {
      const inputRegexp = new RegExp(String.raw`(?:${rule[0].source})\s$`)
      return InputRule.define({
        expr: inputRegexp,
        apply: (state, match) => {
          if (enabled && !enabled(state)) return null
          return applySubstitution(state, match[0].from.pos, match[0].to.pos, rule, match[0].text)
        },
      }).extension
    }),
  )
}

function defineSubstitutionUndo(): GardState.Extension {
  return union(
    substitutionUndoField.extension,
    withPriority(
      defineKeymap({
        Backspace: (wg) => {
          const undo = wg.state.field(substitutionUndoField, false)
          if (!undo) return false
          const marks = wg.state.doc.resolve(undo.from).marks()
          return {
            changes: { from: undo.from, to: undo.to, insert: [Leaf.text(undo.before, marks)] },
            selection: GardSelection.cursor(undo.from + undo.before.length),
            effects: setSubstitutionUndoEffect.of(null),
            userEvent: 'delete.backward',
          }
        },
      }),
      Priority.highest,
    ),
  )
}

function defineSubstitutionEnterRules(
  enabled?: (state: GardState) => boolean,
): GardState.Extension {
  const enterRegexes = SUBSTITUTION_RULES.map((rule) => ({
    rule,
    regex: new RegExp(`(?:${rule[0].source})$`),
  }))

  return withPriority(
    defineKeymap({
      Enter: (wg) => {
        const { state } = wg
        if (enabled && !enabled(state)) return false
        if (!state.selection.isCursor) return false
        const pos = state.sel.from
        const block = pos.textblockParent
        if (!block || block.type.hasRole(Node.Role.Code)) return false
        if (pos.pos !== block.end) return false

        const text = getPlotText(block.node)
        for (const { rule, regex } of enterRegexes) {
          const match = regex.exec(text)
          if (match) {
            const from = block.start + match.index
            const to = from + match[0].length
            const spec = applySubstitution(state, from, to, rule)
            if (spec) return spec
          }
        }
        return false
      },
    }),
    Priority.high,
  )
}

/**
 * Apply the editor's automatic plain-text substitutions.
 */
export function defineSubstitution(enabled?: (state: GardState) => boolean): GardState.Extension {
  return union(
    defineSubstitutionInputRules(enabled),
    defineSubstitutionUndo(),
    defineSubstitutionEnterRules(enabled),
  )
}
