import { noop } from '@ocavue/utils'
import { Leaf, Slice } from 'wordgard/doc'
import { InputRule, KeyBinding, Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, Transaction } from 'wordgard/state'
import { CodeBlock } from 'wordgard/types'

import { getInlineRuns } from './inline-runs.ts'

export interface SubstitutionOptions {
  substitution?: boolean | undefined
}

const EM_DASH = '\u{2014}'
const replacements = new Map([
  ['<-', '←'],
  ['->', '→'],
  ['(c)', '©'],
  ['(r)', '®'],
  ['1/2', '½'],
  ['+/-', '±'],
  ['!=', '≠'],
  ['<<', '«'],
  ['>>', '»'],
  ['--', EM_DASH],
])

const suffix = /<-|(?<!-)->|\([cr]\)|1\/2|\+\/-|!=|<<|>>|(?<!<!)(?<!^(?:-[ \t]*)+)--/
const enterSuffix = new RegExp('(?:' + suffix.source + ')$')
const spaceSuffix = new RegExp('(?:' + suffix.source + ')\\s$')

interface Replacement {
  from: number
  to: number
  before: string
  after: string
}

const replaced = Transaction.Annotation.define<Replacement>('substitution')
const lastReplacement = GardState.Field.define<Replacement | undefined>({
  create: noop,
  update(previous, transaction) {
    const current = transaction.annotation(replaced)
    if (current || !previous) return current
    const from = transaction.changes.mapPos(previous.from)
    const to = transaction.changes.mapPos(previous.to)
    const { empty, head } = transaction.newSelection
    if (
      !empty ||
      head !== to ||
      Slice.get(transaction.newDoc, from, to).textContent() !== previous.after
    )
      return
    return { ...previous, from, to }
  },
})

function substitution(
  state: GardState,
  before: string,
  from: number,
  to: number,
  space: boolean,
): Transaction.Spec | null {
  const block = state.sel.head.textblockParent
  if (!block || block.type === CodeBlock.type || state.readOnly) return null
  if (
    getInlineRuns(block.node).some((run) => {
      return (
        run.mark.name === 'mdCode' && run.from + block.start < to && from < run.to + block.start
      )
    })
  )
    return null
  const replacement = replacements.get(space ? before.slice(0, -1) : before)
  if (!replacement) return null
  const after = space ? replacement + ' ' : replacement
  const end = from + after.length
  return {
    changes: { from, to, insert: [Leaf.text(after)] },
    selection: GardSelection.cursor(end),
    annotations: space ? replaced.of({ from, to: end, before, after }) : [],
    scrollIntoView: true,
  }
}

export function defineSystemSubstitutionGuard() {
  return Wordgard.domEventHandler('beforeinput', (event, editor) => {
    if (event.inputType !== 'insertReplacementText') return false
    const text = event.dataTransfer?.getData('text/plain') || event.data || ''
    if (!text.includes(EM_DASH)) return false
    event.preventDefault()
    const { doc, selection } = editor.state
    requestAnimationFrame(() => {
      if (
        editor.dom.isConnected &&
        editor.state.doc === doc &&
        !editor.state.selection.eq(selection)
      )
        editor.dispatch({ selection })
    })
    return true
  })
}

export function defineSubstitution(options: SubstitutionOptions = {}): GardState.Extension {
  const guard = defineSystemSubstitutionGuard()
  return [
    guard,
    lastReplacement,
    InputRule.define({
      expr: spaceSuffix,
      apply(state, match) {
        if (!options.substitution) return null
        const { from, to, text } = match[0]
        return substitution(state, text, from.pos, to.pos, true)
      },
    }),
    GardState.prec.highest(
      KeyBinding.of({
        key: 'Backspace',
        run(editor) {
          const { state } = editor
          const undo = state.field(lastReplacement)
          if (!options.substitution || !undo || state.readOnly || editor.composing) return false
          return {
            changes: { from: undo.from, to: undo.to, insert: [Leaf.text(undo.before)] },
            selection: GardSelection.cursor(undo.from + undo.before.length),
            scrollIntoView: true,
          }
        },
      }),
    ),
    Wordgard.domEventHandler('keydown', (event, editor) => {
      const { state } = editor
      if (
        !options.substitution ||
        event.key !== 'Enter' ||
        event.shiftKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        editor.composing ||
        !state.selection.empty
      )
        return false
      const block = state.sel.head.textblockParent
      if (!block) return false
      const to = state.selection.head
      const match = enterSuffix.exec(block.node.textContent().slice(0, to - block.start))
      if (match) {
        const spec = substitution(state, match[0], block.start + match.index, to, false)
        if (spec) editor.dispatch(spec)
      }
      return false
    }),
  ]
}
