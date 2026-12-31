import { deleteUnit } from 'wordgard/command'
import type { Mark } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { getMarkTextblockRange } from './hidden-run.ts'
import { getMarksAfter, getMarksBefore } from './inline-query.ts'

interface CompositionState {
  changes: number
  target: Text | null
}

// The internals of `Wordgard` 0.8.0 that it uses itself to start a composition
// next to an inline node.
interface ViewInternals {
  readonly inputState?: {
    composing: CompositionState | null
    wrappingComposition: Mark.Set | null
  }
  readonly observer?: {
    addDirtyRange: (from: number, to: number) => void
  }
}

function getViewInternals(view: Wordgard): ViewInternals {
  return view as unknown as ViewInternals
}

function redrawTextblock(view: Wordgard, pos: number): void {
  const textblock = getMarkTextblockRange(view.state, pos)
  if (textblock) getViewInternals(view).observer?.addDirtyRange(textblock.from, textblock.to)
}

function startIsolatedComposition(view: Wordgard): void {
  const { inputState } = getViewInternals(view)
  if (!inputState || inputState.composing) return
  inputState.composing = { changes: 0, target: null }
  inputState.wrappingComposition = []
  try {
    view.flush()
  } finally {
    inputState.wrappingComposition = null
  }
  // The flush above drops the wrapper elements of the text after the caret.
  // The first input of the composition draws them again.
  redrawTextblock(view, view.state.selection.head)
}

function handleCompositionStart(event: CompositionEvent, view: Wordgard): void {
  if (view.state.readOnly) return
  const { selection } = view.state
  if (!(selection instanceof GardSelection.Text)) return
  // The browser composes over text that is not selected, as Android does with
  // the word at the caret, so it keeps the text node.
  if (selection.empty && event.data) return
  if (!getMarkTextblockRange(view.state, selection.from)) return
  if (!selection.empty) {
    const deletion = deleteUnit({ state: view.state }, 'backward')
    if (!deletion) return
    view.dispatch(deletion)
    view.flush()
  }
  const { state } = view
  const { head } = state.selection
  if (getMarksBefore(state, head).length === 0 && getMarksAfter(state, head).length === 0) return
  startIsolatedComposition(view)
}

/**
 * Next to marked text, the browser puts composition text inside the elements
 * of those marks. There the text can be hidden, and Wordgard redraws it
 * outside of its wrapper elements, so the browser writes the next input of the
 * composition to a wrong position.
 *
 * With this extension, a composition next to marked text starts in a text node
 * of its own, outside every mark element. The marks apply when the composition
 * ends.
 */
export function defineCompositionStart(): GardState.Extension {
  let isolated = false

  // Wordgard calls these observers before its own.
  // TODO: Remove when Wordgard keeps the wrappers around a composition. In 0.8.0
  // `ContentUpdate.composition` drops the result of `enterSpanning`.
  return [
    Wordgard.domEventObserver('compositionstart', (event, view) => {
      handleCompositionStart(event, view)
      isolated = !!getViewInternals(view).inputState?.composing
    }),
    Wordgard.domEventObserver('compositionend', (_event, view) => {
      if (!isolated) return
      isolated = false
      redrawTextblock(view, view.state.selection.head)
      queueMicrotask(() => {
        if (view.dom.isConnected) view.flush()
      })
    }),
  ]
}
