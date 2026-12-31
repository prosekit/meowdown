import type { Plot } from 'wordgard/doc'
import { Decoration } from 'wordgard/editor'
import type { GardState, Transaction } from 'wordgard/state'

type Extender = (transaction: Transaction) => Transaction.Spec | null

type RangeSource = (state: GardState) => Decoration.Range.Set

type PlotRanges = (
  plot: Plot,
  add: (decoration: Decoration.Range, from: number, to: number) => void,
) => void

function reportFeatureError(feature: string, error: unknown): void {
  console.error(`[meowdown] Failed to ${feature}:`, error)
  // Node.js has no `reportError`.
  if (typeof reportError === 'function') reportError(error)
}

/**
 * Wrap a `Transaction.extender` so that a throw is reported and adds nothing to
 * the transaction. Otherwise the whole dispatch fails, and text the browser
 * already inserted never reaches the editor state.
 *
 * `feature` completes the sentence "Failed to ...".
 */
export function guardExtender(feature: string, extender: Extender): Extender {
  return (transaction) => {
    try {
      return extender(transaction)
    } catch (error) {
      reportFeatureError(feature, error)
      return null
    }
  }
}

/**
 * Wrap the `create` of a state field so that a throw is reported and the field
 * starts with the value of `recover`.
 */
export function guardFieldCreate<Value>(
  feature: string,
  create: (state: GardState) => Value,
  recover: (state: GardState) => Value,
): (state: GardState) => Value {
  return (state) => {
    try {
      return create(state)
    } catch (error) {
      reportFeatureError(feature, error)
      return recover(state)
    }
  }
}

/**
 * Wrap the `update` of a state field so that a throw is reported and the field
 * gets the value of `recover`. The previous value can hold positions in the old
 * document, so `recover` must map or drop them.
 */
export function guardFieldUpdate<Value>(
  feature: string,
  update: (value: Value, transaction: Transaction) => Value,
  recover: (value: Value, transaction: Transaction) => Value,
): (value: Value, transaction: Transaction) => Value {
  return (value, transaction) => {
    try {
      return update(value, transaction)
    } catch (error) {
      reportFeatureError(feature, error)
      return recover(value, transaction)
    }
  }
}

/**
 * Wrap a `Decoration.Range.source` so that a throw is reported and draws no
 * decorations. The editor reads the sources in the middle of a view update.
 */
export function guardDecorations(feature: string, source: RangeSource): RangeSource {
  return (state) => {
    try {
      return source(state)
    } catch (error) {
      reportFeatureError(feature, error)
      return Decoration.Range.none
    }
  }
}

/**
 * Wrap the `ranges` of `decoratePlots` so that a throw is reported and adds no
 * more decorations to the plot.
 */
export function guardPlotRanges(feature: string, ranges: PlotRanges): PlotRanges {
  return (plot, add) => {
    try {
      ranges(plot, add)
    } catch (error) {
      reportFeatureError(feature, error)
    }
  }
}
