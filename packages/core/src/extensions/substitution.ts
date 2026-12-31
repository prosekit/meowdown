import { supportsRegexLookbehind } from '@ocavue/utils'
import { Command, deleteUnit, enter } from 'wordgard/command'
import { Leaf, Node } from 'wordgard/doc'
import { InputRule } from 'wordgard/editor'
import { GardState, Transaction } from 'wordgard/state'

import { toWordgardCommand, type EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

import { findMark, forEachChunk } from './inline-query.ts'

type SubstitutionRule = [regexp: RegExp, replacement: string]

const SUBSTITUTION_RULES: SubstitutionRule[] = [
  [/<-/, '←'],
  // `-->` is Markdown's HTML comment closing delimiter.
  [new RegExp((supportsRegexLookbehind() ? '(?<!-)' : '') + '->'), '→'],
  [/\(c\)/, '©'],
  [/\(r\)/, '®'],
  [/1\/2/, '½'],
  [/\+\/-/, '±'],
  [/!=/, '≠'],
  [/<</, '«'],
  [/>>/, '»'],
  // Keep HTML comment openers and thematic-break markers literal.
  [
    new RegExp((supportsRegexLookbehind() ? String.raw`(?<!<!)(?<!^(?:-[ \t]*)+)` : '') + '--'),
    '—',
  ],
]

type SubstitutionPredicate = (state: GardState) => boolean

interface SubstitutionUndoState {
  from: number
  to: number
  before: string
  after: string
}

/**
 * Starts tracking a fresh substitution, or stops tracking after a Backspace restore.
 */
const trackSubstitution = /* @__PURE__ */ Transaction.Effect.define<
  SubstitutionUndoState | undefined
>()

const substitutionUndoField = /* @__PURE__ */ GardState.Field.define<
  SubstitutionUndoState | undefined
>({
  name: 'meowdown-substitution-undo',
  create: () => undefined,
  update: (previous, transaction) => {
    for (const effect of transaction.effects) {
      if (effect.is(trackSubstitution)) return effect.value
    }
    if (!previous) return undefined

    // Unrelated transaction: re-map the recorded range so it still
    // covers the replacement text in the changed document.
    const from = transaction.changes.mapPos(previous.from, 1)
    const to = transaction.changes.mapPos(previous.to, 1)
    // Keep tracking only while the caret sits right after the untouched
    // replacement; otherwise drop the state so Backspace behaves normally.
    const selection = transaction.newSelection
    const stillImmediatelyAfterReplacement =
      selection.isCursor &&
      selection.head === to &&
      transaction.newDoc.textContent({ from, to }) === previous.after
    if (!stillImmediatelyAfterReplacement) return undefined
    return from === previous.from && to === previous.to ? previous : { ...previous, from, to }
  },
})

function isInlineCode(state: GardState, from: number, to: number): boolean {
  let found = false
  forEachChunk(state, from, to, (_from, _to, marks) => {
    found ||= findMark(marks, 'mdCode') != null
  })
  return found
}

function createSubstitution(
  state: GardState,
  from: number,
  to: number,
  rule: SubstitutionRule,
  undoText?: string,
): Transaction.Spec | undefined {
  if (isInlineCode(state, from, to)) return undefined

  const [, replacement] = rule
  const text = undoText == null ? replacement : `${replacement} `
  return {
    changes: { from, to, insert: [Leaf.text(text)] },
    effects:
      undoText == null
        ? undefined
        : trackSubstitution.of({ from, to: from + text.length, before: undoText, after: text }),
  }
}

function defineSubstitutionInputRules(enabled?: SubstitutionPredicate): GardState.Extension {
  return SUBSTITUTION_RULES.map((rule) => {
    return InputRule.define({
      expr: new RegExp(String.raw`(?:${rule[0].source})\s$`),
      apply: (state, [match]) => {
        if (enabled && !enabled(state)) return null
        return createSubstitution(state, match.from.pos, match.to.pos, rule, match.text) ?? null
      },
    })
  })
}

const restoreSubstitution: EditorCommand = (state, dispatch) => {
  const undo = state.field(substitutionUndoField, false)
  if (!undo || state.readOnly) return false
  dispatch?.({
    changes: { from: undo.from, to: undo.to, insert: [Leaf.text(undo.before)] },
    effects: trackSubstitution.of(undefined),
    userEvent: 'delete.backward',
  })
  return true
}

function defineSubstitutionUndo(): GardState.Extension {
  const restore = toWordgardCommand(restoreSubstitution)
  return [
    substitutionUndoField,
    GardState.prec.highest([
      defineKeymap({ Backspace: restoreSubstitution }),
      // A software keyboard deletes without a Backspace key event.
      Command.handler(deleteUnit, (view, direction) => {
        return direction === 'backward' && restore(view, null)
      }),
    ]),
  ]
}

const ENTER_RULES: SubstitutionRule[] = SUBSTITUTION_RULES.map(([regexp, replacement]) => {
  return [new RegExp(`(?:${regexp.source})$`), replacement]
})

// Replace the text in front of the caret, then let the next handler split the block.
function createEnterCommand(enabled?: SubstitutionPredicate): EditorCommand {
  return (state, dispatch, view) => {
    if (!dispatch || !view || view.composing || state.readOnly) return false
    if (enabled && !enabled(state)) return false
    const { isCursor, head } = state.selection
    const textblock = state.sel.head.textblockParent
    if (!isCursor || !textblock || textblock.type.hasRole(Node.Role.Code)) return false

    const textBefore = state.doc.textContent({ from: textblock.start, to: head })
    for (const rule of ENTER_RULES) {
      const match = rule[0].exec(textBefore)
      const spec = match && createSubstitution(state, head - match[0].length, head, rule)
      if (spec) {
        dispatch(spec)
        return false
      }
    }
    return false
  }
}

function defineSubstitutionEnterRules(enabled?: SubstitutionPredicate): GardState.Extension {
  const command = createEnterCommand(enabled)
  return [
    defineKeymap({ Enter: command }),
    // A software keyboard splits without an Enter key event.
    GardState.prec.high(Command.handler(enter, toWordgardCommand(command))),
  ]
}

/**
 * Apply the editor's automatic plain-text substitutions.
 */
export function defineSubstitution(enabled?: SubstitutionPredicate): GardState.Extension {
  return [
    defineSubstitutionInputRules(enabled),
    defineSubstitutionUndo(),
    defineSubstitutionEnterRules(enabled),
  ]
}
