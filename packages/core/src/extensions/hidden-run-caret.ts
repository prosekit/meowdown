import type { ChangeSet } from 'wordgard/doc'
import { Command, moveByUnit } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, Transaction, type GardState } from 'wordgard/state'

import { defineKeymap, Priority, union, withPriority } from '../editor.ts'
import { MeowdownCodeBlock } from '../schema/index.ts'
import { getIsComposing } from '../utils/composition.ts'
import { getIsPointerSelection } from '../utils/input-modality.ts'

import { updateEditorConfigEffect } from './editor-config-getter.ts'
import {
  getHiddenRunAfter,
  getHiddenRunAround,
  getHiddenRunBefore,
  getRestPosition,
  getUnitMarkerRuns,
  isHiddenChar,
  type DocHolder,
} from './hidden-run.ts'
import { getMarkMode } from './mark-mode-config.ts'
import type { MarkMode } from './mark-mode.ts'

// In Wordgard, `coordsAtPos(pos, assoc)` defaults to `assoc = -1`, which
// returns height 0 if the character before `pos` is inside `font-size: 0`
// hidden syntax. Always associate the snapped cursor with the visible side:
// `1` when right after a hidden run (`run.to`), `-1` when right before (`run.from`).
function getCursorSide(state: DocHolder, pos: number): -1 | 1 | undefined {
  const hiddenBefore = isHiddenChar(state, pos - 1)
  const hiddenAfter = isHiddenChar(state, pos)
  if (hiddenBefore && !hiddenAfter) return 1
  if (!hiddenBefore && hiddenAfter) return -1
  return undefined
}

function getEffectiveMarkMode(tr: Transaction): MarkMode {
  let mode = getMarkMode(tr.startState)
  for (const effect of tr.effects) {
    if (effect.is(updateEditorConfigEffect) && effect.value.markMode != null) {
      mode = effect.value.markMode
    }
  }
  return mode
}

function isPointerSelectionTransaction(tr: Transaction): boolean {
  return (
    tr.isUserEvent('select.pointer') ||
    (getIsPointerSelection() && tr.selection != null && !tr.docChanged)
  )
}

// Keeps the hide-mode caret on rest positions, whatever moved it: arrow keys,
// clicks, vertical motion, Home/End, shift-extension, or programmatic
// setSelection. Keyboard motion continues through a run interior in the travel
// direction; a pointer caret snaps to the unit's outer edge; a range selection
// expands outward so it never cuts a run in half.
const snapExtender = Transaction.extender.of((tr) => {
  try {
    if (getIsComposing()) return null
    if (getEffectiveMarkMode(tr) !== 'hide') return null

    const selection = tr.newSelection
    if (!(selection instanceof GardSelection.Text)) return null

    const docHolder: DocHolder = { doc: tr.newDoc }

    if (selection.empty) {
      const isPointer = isPointerSelectionTransaction(tr)
      const next = getRestPosition(
        docHolder,
        tr.startState.selection.head,
        selection.head,
        isPointer,
      )
      const side = getCursorSide(docHolder, next)
      if (next === selection.head && (side == null || selection.headSide === side)) {
        return null
      }
      return { selection: GardSelection.cursor(next, side) }
    }

    const from = getHiddenRunAround(docHolder, selection.from)?.from ?? selection.from
    const to = getHiddenRunAround(docHolder, selection.to)?.to ?? selection.to
    if (from === selection.from && to === selection.to) return null

    const anchor = selection.anchor === selection.from ? from : to
    const head = selection.head === selection.from ? from : to
    return { selection: GardSelection.range(anchor, head) }
  } catch (error) {
    reportError(error)
    return null
  }
})

// Move the caret to the unit's outer edge and decline the key, so the regular
// Enter chain (flat-list, base keymap) performs the split there. A split can
// then never separate a unit from half of its markers.
function relocateEnterSplit(wg: Wordgard): boolean {
  const { state } = wg
  if (getMarkMode(state) !== 'hide') return false
  const selection = state.selection
  if (!(selection instanceof GardSelection.Text) || !selection.empty) return false
  const outer = getRestPosition(state, selection.head, selection.head, true)
  if (outer === selection.head) return false
  const side = getCursorSide(state, outer)
  wg.dispatch({ selection: GardSelection.cursor(outer, side) })
  return false
}

// Deleting into a hidden run dissolves the run's unit: both marker runs go,
// the content stays. The adjacent marker character selects WHICH unit
// dissolves when runs of adjacent units merge.
function createUnformatCommand(direction: -1 | 1): (wg: Wordgard) => boolean | Transaction.Spec {
  return (wg) => {
    const { state } = wg
    if (getMarkMode(state) !== 'hide') return false
    const selection = state.selection
    if (!(selection instanceof GardSelection.Text) || !selection.empty) return false
    const resolved = state.doc.resolve(selection.head)
    if (!resolved.parent.node.isTextblock || resolved.parent.type === MeowdownCodeBlock) {
      return false
    }
    const run =
      direction === -1
        ? getHiddenRunBefore(state, selection.head)
        : getHiddenRunAfter(state, selection.head)
    if (run == null) return false
    const markerChar = direction === -1 ? run.to - 1 : run.from
    const markerRuns = getUnitMarkerRuns(state, markerChar)
    const changes: ChangeSet.Change[] =
      markerRuns.length === 0
        ? [{ from: run.from, to: run.to }]
        : [...markerRuns]
            .sort((a, b) => a.from - b.from)
            .map((markerRun) => ({ from: markerRun.from, to: markerRun.to }))
    return { changes }
  }
}

const backspaceUnformat = createUnformatCommand(-1)
const deleteUnformat = createUnformatCommand(1)

// Virtual keyboards deliver deletion as beforeinput without a matching
// keydown, so the keymap never sees it. Chrome Android fires these
// uncancelable; there the native per-char deletion proceeds and the reparse
// plus the snap keep the result consistent.
const beforeInputHandler = Wordgard.domEventHandler('beforeinput', (event, wg) => {
  if (wg.composing) return false
  const command =
    event.inputType === 'deleteContentBackward'
      ? backspaceUnformat
      : event.inputType === 'deleteContentForward'
        ? deleteUnformat
        : undefined
  if (command == null) return false
  const result = command(wg)
  if (result === false) return false
  if (typeof result !== 'boolean') {
    wg.dispatch(result)
  }
  event.preventDefault()
  return true
})

const hideMoveByUnit = Command.handler(moveByUnit, (target, { dir, extend }) => {
  const { state } = target
  if (getMarkMode(state) !== 'hide') return false
  const selection = state.selection
  if (!(selection instanceof GardSelection.Text)) return false
  const backward = dir === 'left' || dir === 'backward'
  const run = backward
    ? getHiddenRunBefore(state, selection.head)
    : getHiddenRunAfter(state, selection.head)
  if (!run) return false
  const nextHead = backward ? run.from : run.to
  if (extend) {
    return {
      selection: GardSelection.range(selection.anchor, nextHead, backward ? -1 : 1),
      scrollIntoView: true,
    }
  }
  return {
    selection: GardSelection.cursor(nextHead, backward ? -1 : 1),
    scrollIntoView: true,
  }
})

export function defineHiddenRunCaret(): GardState.Extension {
  return union(
    snapExtender,
    hideMoveByUnit,
    beforeInputHandler,
    withPriority(
      defineKeymap({
        Enter: relocateEnterSplit,
        Backspace: backspaceUnformat,
        Delete: deleteUnformat,
      }),
      Priority.highest,
    ),
  )
}
