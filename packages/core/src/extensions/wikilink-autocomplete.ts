import type { ChangeSet, Pos } from 'wordgard/doc'
import { Decoration, Wordgard } from 'wordgard/editor'
import { GardState, Transaction } from 'wordgard/state'

import { triggerInserted } from './commands.ts'
import { findMark, getMarksBefore } from './inline-query.ts'
import { isNodeOfType } from './node-names.ts'

/**
 * Options for the {@link MatchHandler} callback.
 */
export interface MatchHandlerOptions {
  state: GardState
  /**
   * The result of `RegExp.exec`.
   */
  match: RegExpExecArray
  /**
   * The start position of the matched text.
   */
  from: number
  /**
   * The end position of the matched text.
   */
  to: number
  /**
   * Call this function to ignore the match, for example when the user presses
   * the `Escape` key.
   */
  ignoreMatch: () => void
  /**
   * Call this function to delete the matched text.
   */
  deleteMatch: () => void
}

/**
 * Called when a rule starts to match, and on every later update while the rule
 * still matches.
 */
export type MatchHandler = (options: MatchHandlerOptions) => void

export type CanMatchPredicate = (options: { state: GardState }) => boolean

export interface AutocompleteRuleOptions {
  /**
   * The regular expression to match against the text before the cursor.
   */
  regex: RegExp
  onEnter: MatchHandler
  /**
   * Called when the rule stops matching.
   */
  onLeave?: VoidFunction | undefined
  /**
   * Whether the rule applies in the current state. By default, a rule applies
   * outside code blocks and inline code.
   */
  canMatch?: CanMatchPredicate | undefined
  /**
   * Whether an active match follows the text cursor when it moves without
   * editing. The query then grows and shrinks with the cursor. If the text no
   * longer matches, the match closes, and typing can open it again.
   *
   * @default false
   */
  followCursor?: boolean | undefined
}

function canMatchOutsideCode({ state }: { state: GardState }): boolean {
  const { parent, pos } = state.sel.from
  return !isNodeOfType(parent.node, 'codeBlock') && !findMark(getMarksBefore(state, pos), 'mdCode')
}

/**
 * An autocomplete rule for {@link defineAutocomplete}.
 */
export class AutocompleteRule {
  readonly regex: RegExp
  readonly onEnter: MatchHandler
  readonly onLeave: VoidFunction | undefined
  readonly canMatch: CanMatchPredicate
  readonly followCursor: boolean

  constructor(options: AutocompleteRuleOptions) {
    this.regex = options.regex
    this.onEnter = options.onEnter
    this.onLeave = options.onLeave
    this.canMatch = options.canMatch ?? canMatchOutsideCode
    this.followCursor = options.followCursor ?? false
  }
}

interface Matching {
  readonly rule: AutocompleteRule
  readonly match: RegExpExecArray
  readonly from: number
  readonly to: number
}

interface AutocompleteState {
  /**
   * The start positions of dismissed matches.
   */
  readonly ignores: readonly number[]
  readonly matching: Matching | undefined
}

const MAX_MATCH_LENGTH = 200

const MATCH_CLASS = 'prosekit-autocomplete-match'

const autocompleteRules = /* @__PURE__ */ GardState.Facet.define<AutocompleteRule>({
  name: 'meowdown-autocomplete-rules',
})

const ignoreMatchEffect = /* @__PURE__ */ Transaction.Effect.define<undefined>()

function matchRule(
  state: GardState,
  textFrom: number,
  textTo: number,
  ignores: readonly number[],
): Matching | undefined {
  // Skip the text up to the rightmost ignored trigger, including the trigger
  // character itself.
  const ignore = Math.max(-1, ...ignores.filter((pos) => pos >= textFrom && pos < textTo))
  const start = ignore >= 0 ? ignore + 1 : textFrom
  if (start >= textTo) return undefined
  const text = state.doc.textContent({ from: start, to: textTo })

  for (const rule of state.facet(autocompleteRules)) {
    if (!rule.canMatch({ state })) continue
    rule.regex.lastIndex = 0
    const match = rule.regex.exec(text)
    if (match) return { rule, match, from: start + match.index, to: textTo }
  }
  return undefined
}

function matchBeforeCursor(state: GardState, ignores: readonly number[]): Matching | undefined {
  const head: Pos = state.sel.head
  const textblock = head.textblockParent
  if (!textblock) return undefined
  const from = Math.max(textblock.start, head.pos - MAX_MATCH_LENGTH)
  return matchRule(state, from, head.pos, ignores)
}

function isTypedInsertion(transaction: Transaction): boolean {
  if (!transaction.docChanged || !transaction.isUserEvent('input.type')) return false
  let isInsertion = true
  transaction.changes.iterChangedRanges((fromA, toA) => {
    if (fromA !== toA) isInsertion = false
  })
  return isInsertion
}

// A failed match after a cursor move closes the matching without ignoring it,
// so typing can reopen it.
function followCursor(
  previous: Matching,
  state: GardState,
  ignores: readonly number[],
): Matching | undefined {
  const { head } = state.selection
  if (head <= previous.from || head - previous.from > MAX_MATCH_LENGTH) return undefined
  const start = state.doc.resolve(previous.from).parent.start
  if (state.sel.head.parent.start !== start) return undefined
  return matchRule(state, previous.from, head, ignores)
}

function mapIgnores(ignores: readonly number[], changes: ChangeSet): number[] {
  const mapped: number[] = []
  for (const ignore of ignores) {
    const pos = changes.mapPos(ignore, 1, 'around')
    if (pos != null && !mapped.includes(pos)) mapped.push(pos)
  }
  return mapped
}

function mapMatching(matching: Matching, changes: ChangeSet): Matching {
  return {
    ...matching,
    from: changes.mapPos(matching.from, 1),
    to: changes.mapPos(matching.to, -1),
  }
}

function updateAutocomplete(value: AutocompleteState, transaction: Transaction): AutocompleteState {
  const { state, startState, changes } = transaction
  const isIgnored = transaction.effects.some((effect) => effect.is(ignoreMatchEffect))
  if (!isIgnored && !transaction.docChanged && state.selection.eq(startState.selection))
    return value

  const ignores = mapIgnores(value.ignores, changes)
  const previous = value.matching && mapMatching(value.matching, changes)

  if (isIgnored) {
    if (previous) ignores.push(previous.from)
    return { matching: undefined, ignores }
  }

  const isTriggered = transaction.annotation(triggerInserted) === true
  if (isTriggered || isTypedInsertion(transaction)) {
    const matching = matchBeforeCursor(state, ignores)
    if (matching && previous && previous.from !== matching.from) ignores.push(previous.from)
    if (matching || isTriggered) return { matching, ignores }
  }

  if (!previous) return { matching: undefined, ignores }

  const { selection } = state
  if (previous.rule.followCursor && !transaction.docChanged && selection.isCursor) {
    return { matching: followCursor(previous, state, ignores), ignores }
  }
  if (selection.to < previous.from || selection.from > previous.to) {
    ignores.push(previous.from)
    return { matching: undefined, ignores }
  }
  return { matching: matchRule(state, previous.from, previous.to, ignores), ignores }
}

function createMatchDecorations({ matching }: AutocompleteState): Decoration.Range.Set {
  if (!matching || matching.from >= matching.to) return Decoration.Range.none
  const decoration = Decoration.Range.wrapper('span', {
    attributes: { class: MATCH_CLASS, 'data-autocomplete-match-text': matching.match[0] },
    rank: 1,
    scope: 'all',
  })
  return Decoration.Range.set([[decoration, matching.from, matching.to]])
}

const autocompleteField: GardState.Field<AutocompleteState> =
  /* @__PURE__ */ GardState.Field.define<AutocompleteState>({
    name: 'meowdown-autocomplete',
    create: () => ({ ignores: [], matching: undefined }),
    update: updateAutocomplete,
    provide: (field) => {
      return Decoration.Range.source.of((state) => createMatchDecorations(state.field(field)))
    },
  })

function notifyRules({ editor, startState, state }: Wordgard.Update): void {
  const previous = startState.field(autocompleteField, false)?.matching
  const current = state.field(autocompleteField, false)?.matching
  if (previous && previous.rule !== current?.rule) previous.rule.onLeave?.()
  if (!current) return

  const { from, to, match, rule } = current
  const text = state.doc.textContent({ from, to })
  rule.onEnter({
    state,
    match,
    from,
    to,
    deleteMatch: () => {
      const { doc } = editor.state
      if (to > doc.contentLength || doc.textContent({ from, to }) !== text) return
      editor.dispatch({ changes: { from, to }, userEvent: 'delete' })
    },
    ignoreMatch: () => editor.dispatch({ effects: ignoreMatchEffect.of(undefined) }),
  })
}

const autocompleteBase: GardState.Extension = [
  autocompleteField,
  /* @__PURE__ */ Wordgard.updateListener.of(notifyRules),
]

/**
 * Run `rule` when the text before the cursor matches its regular expression.
 * The matched text gets the class `prosekit-autocomplete-match` and the
 * attribute `data-autocomplete-match-text`.
 */
export function defineAutocomplete(rule: AutocompleteRule): GardState.Extension {
  return [autocompleteBase, autocompleteRules.of(rule)]
}
