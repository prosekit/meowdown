import { debounce } from '@ocavue/utils'
import { Mark, Node, type ChangeSet, type Plot } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { Correction, GardState, Transaction } from 'wordgard/state'

import {
  getPlotText,
  isTextLeaf,
  MdPack,
  MeowdownCodeBlock,
  type MdPackAttrs,
} from '../schema/index.ts'
import type { PositionRange } from '../utils/range.ts'

import { getEditorConfig, updateEditorConfigEffect } from './editor-config-getter.ts'
import { packAttrsEqual } from './inline-marks.ts'
import {
  inlineTextToMarkChunksWithContext,
  type InlineMarkOptions,
} from './inline-text-to-mark-chunks.ts'
import type { MarkChunk } from './mark-chunk.ts'
import {
  collectReferenceDefinitions,
  isReferenceDefinitionNode,
  updateReferenceDefinitions,
  type ReferenceDefinition,
  type ReferenceDefinitionIndex,
  type ReferenceDefinitions,
} from './reference-links.ts'
import { getMarkBuilders } from './schema.ts'

const RESTYLE_DEBOUNCE_MS = 200

const inlineMarksAppliedAnnotation = Transaction.Annotation.define<boolean>(
  'meowdown-inline-marks-applied',
)

export const triggerInlineMarksEffect = Transaction.Effect.define<null>({
  name: 'meowdown-inline-marks-trigger',
})

const restyleInlineMarksEffect = Transaction.Effect.define<null>({
  name: 'meowdown-inline-marks-restyle',
})

interface InlineMarkPluginState {
  readonly externalDefinitions: ReferenceDefinitions | undefined
  readonly references: ReferenceDefinitionIndex
  readonly pendingReferenceKeys: ReadonlySet<string>
}

interface CachedChunks {
  readonly isReferenceDefinition: boolean
  readonly referencedKeys: ReadonlySet<string>
  readonly chunks: readonly MarkChunk[]
}

const emptyReferenceKeys: ReadonlySet<string> = new Set()

let chunkCacheParses = 0
let chunkCacheHits = 0

/**
 * @internal
 */
export function resetCacheStats(): void {
  chunkCacheParses = 0
  chunkCacheHits = 0
}

/**
 * @internal
 */
export function getCacheStats(): { parses: number; hits: number } {
  return { parses: chunkCacheParses, hits: chunkCacheHits }
}

function setsIntersect(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  for (const value of left) {
    if (right.has(value)) return true
  }
  return false
}

function shiftChunks(chunks: readonly MarkChunk[], offset: number): MarkChunk[] {
  const shifted: MarkChunk[] = []
  for (const [from, to, marks] of chunks) {
    shifted.push([from + offset, to + offset, marks])
  }
  return shifted
}

function diffBlockMarks(
  plot: Plot,
  blockContentStart: number,
  chunks: readonly MarkChunk[],
): ChangeSet.Change[] {
  const changes: ChangeSet.Change[] = []
  let cursor = blockContentStart
  let chunkIndex = 0

  for (const child of plot.content) {
    const childStart = cursor
    const childEnd = cursor + child.length
    cursor = childEnd

    if (!isTextLeaf(child)) continue

    while (chunkIndex < chunks.length && chunks[chunkIndex][1] <= childStart) {
      chunkIndex++
    }

    const current = child.marks
    for (let i = chunkIndex; i < chunks.length; i++) {
      const [chunkFrom, chunkTo, desired] = chunks[i]
      if (chunkFrom >= childEnd) break

      const segFrom = Math.max(childStart, chunkFrom)
      const segTo = Math.min(childEnd, chunkTo)
      if (segFrom >= segTo) continue
      if (Mark.sameSet(current, desired)) continue

      for (const oldMark of current) {
        if (oldMark.type === MdPack) {
          const newPack = MdPack.isInSet(desired)
          const oldVals = oldMark.value as readonly MdPackAttrs[]
          const toRemove = newPack
            ? oldVals.filter((a) => !newPack.value.some((b) => packAttrsEqual(a, b)))
            : oldVals
          if (toRemove.length > 0) {
            changes.push({ from: segFrom, to: segTo, remove: MdPack.of(toRemove) })
          }
        } else if (!oldMark.type.isInSet(desired)) {
          changes.push({ from: segFrom, to: segTo, remove: oldMark })
        }
      }

      for (const newMark of desired) {
        if (newMark.type === MdPack) {
          const oldPack = MdPack.isInSet(current)
          const newVals = newMark.value as readonly MdPackAttrs[]
          const toAdd = oldPack
            ? newVals.filter((a) => !oldPack.value.some((b) => packAttrsEqual(a, b)))
            : newVals
          if (toAdd.length > 0) {
            changes.push({ from: segFrom, to: segTo, add: MdPack.of(toAdd) })
          }
        } else {
          const oldMark = newMark.type.isInSet(current)
          if (!oldMark || !oldMark.eq(newMark)) {
            changes.push({ from: segFrom, to: segTo, add: newMark })
          }
        }
      }
    }
  }

  return changes
}

/**
 * Standalone Wordgard `Correction` that scans textblocks and synchronizes
 * their inline Markdown marks. Can be called via `inlineMarkCorrection.scan(state)`
 * to style an initial document.
 */
export const inlineMarkCorrection: Correction = Correction.onContent(
  Node.Group.Textblock,
  (posPlot) => {
    if (posPlot.type === MeowdownCodeBlock) return null
    if (posPlot.content.length === 0) return null

    const references = collectReferenceDefinitions(posPlot.doc)
    const isRefDef = isReferenceDefinitionNode(
      posPlot.node,
      posPlot.parent?.node ?? null,
      posPlot.index,
    )
    const relative = inlineTextToMarkChunksWithContext(
      getMarkBuilders(),
      getPlotText(posPlot.node),
      undefined,
      {
        referenceDefinitions: references.definitions,
        isReferenceDefinition: isRefDef,
      },
    )
    const shifted = posPlot.start === 0 ? relative : shiftChunks(relative, posPlot.start)
    const changes = diffBlockMarks(posPlot.node, posPlot.start, shifted)
    return changes.length > 0 ? changes : null
  },
)

function definitionsEqual(
  left: ReferenceDefinition | undefined,
  right: ReferenceDefinition | undefined,
): boolean {
  return left?.href === right?.href && left?.title === right?.title
}

function getChangedReferenceKeys(
  previous: ReferenceDefinitions | undefined,
  current: ReferenceDefinitions,
): ReadonlySet<string> {
  if (previous == null) return new Set(current.keys())

  const changed = new Set<string>()
  for (const [key, definition] of previous) {
    if (!definitionsEqual(definition, current.get(key))) changed.add(key)
  }
  for (const [key, definition] of current) {
    if (!definitionsEqual(definition, previous.get(key))) changed.add(key)
  }
  return changed
}

function mergeReferenceKeys(
  previous: ReadonlySet<string>,
  current: ReadonlySet<string>,
): ReadonlySet<string> {
  if (previous.size === 0) return current
  const merged = new Set(previous)
  for (const key of current) merged.add(key)
  return merged
}

function isSingleParagraphState(state: GardState): boolean {
  return !!getEditorConfig(state).singleParagraph
}

function collectReferences(
  doc: Plot.Doc,
  external: ReferenceDefinitions | undefined,
  singleParagraph: boolean,
): ReferenceDefinitionIndex {
  const local: ReferenceDefinitionIndex = singleParagraph
    ? { nodes: new Set<Plot>(), definitions: new Map() }
    : collectReferenceDefinitions(doc)
  return external
    ? { nodes: local.nodes, definitions: new Map([...external, ...local.definitions]) }
    : local
}

function computeAffectedRange(tr: Transaction): PositionRange {
  let from = Infinity
  let to = -Infinity
  tr.changes.iterChangedRanges((_oldStart, _oldEnd, newStart, newEnd) => {
    if (newStart < from) from = newStart
    if (newEnd > to) to = newEnd
  })
  const docLength = tr.newDoc.length
  if (from > to) {
    return { from: 0, to: docLength }
  }
  return {
    from: Math.max(0, from),
    to: Math.min(docLength, to),
  }
}

function getEffectiveOptions(
  tr: Transaction,
  getOptions?: (state: GardState) => InlineMarkOptions | undefined,
): InlineMarkOptions | undefined {
  const base = getOptions?.(tr.startState)
  let updated = base
  for (const effect of tr.effects) {
    if (effect.is(updateEditorConfigEffect)) {
      updated = { ...updated, ...effect.value }
    }
  }
  return updated
}

let activeField: GardState.Field<InlineMarkPluginState> | undefined

/**
 * @internal
 */
export function flushPendingRestyle(wg: Wordgard): void {
  if (activeField == null) return
  if ((wg.state.field(activeField, false)?.pendingReferenceKeys.size ?? 0) > 0) {
    wg.dispatch({ effects: restyleInlineMarksEffect.of(null) })
  }
}

export function defineInlineMarkPlugin(
  getOptions?: (state: GardState) => InlineMarkOptions | undefined,
): GardState.Extension {
  const chunkCache = new WeakMap<Plot, CachedChunks>()

  const inlineMarkField = GardState.Field.define<InlineMarkPluginState>({
    name: 'meowdown-inline-mark',
    create(state) {
      const external = getOptions?.(state)?.referenceDefinitions
      return {
        externalDefinitions: external,
        references: collectReferences(state.doc, external, isSingleParagraphState(state)),
        pendingReferenceKeys: emptyReferenceKeys,
      }
    },
    update(value, tr) {
      if (tr.effects.some((effect) => effect.is(restyleInlineMarksEffect))) {
        return value.pendingReferenceKeys.size === 0
          ? value
          : { ...value, pendingReferenceKeys: emptyReferenceKeys }
      }
      if (tr.annotation(inlineMarksAppliedAnnotation)) return value

      const options = getEffectiveOptions(tr, getOptions)
      const externalDefinitions = options?.referenceDefinitions
      let singleParagraph = isSingleParagraphState(tr.startState)
      for (const effect of tr.effects) {
        if (effect.is(updateEditorConfigEffect) && effect.value.singleParagraph != null) {
          singleParagraph = !!effect.value.singleParagraph
        }
      }

      const references =
        singleParagraph ||
        externalDefinitions !== value.externalDefinitions ||
        (externalDefinitions && tr.docChanged)
          ? collectReferences(tr.newDoc, externalDefinitions, singleParagraph)
          : updateReferenceDefinitions(value.references, tr, tr.newDoc)

      if (references === value.references) return value

      const changedKeys = getChangedReferenceKeys(
        value.references.definitions,
        references.definitions,
      )
      if (changedKeys.size === 0) {
        return {
          externalDefinitions,
          references,
          pendingReferenceKeys: value.pendingReferenceKeys,
        }
      }
      return {
        externalDefinitions,
        references,
        pendingReferenceKeys: mergeReferenceKeys(value.pendingReferenceKeys, changedKeys),
      }
    },
  })

  activeField = inlineMarkField

  function chunksForTextblock(
    node: Plot,
    baseOffset: number,
    options: InlineMarkOptions | undefined,
    references: ReferenceDefinitionIndex,
    changedKeys: ReadonlySet<string>,
    isReferenceDefinition: boolean,
  ): readonly MarkChunk[] {
    const cached = chunkCache.get(node)
    let relative: readonly MarkChunk[]

    if (
      cached?.isReferenceDefinition === isReferenceDefinition &&
      !setsIntersect(cached.referencedKeys, changedKeys)
    ) {
      chunkCacheHits++
      relative = cached.chunks
    } else {
      chunkCacheParses++
      const referencedKeys = new Set<string>()
      relative = inlineTextToMarkChunksWithContext(getMarkBuilders(), getPlotText(node), options, {
        referenceDefinitions: references.definitions,
        isReferenceDefinition,
        referencedKeys,
      })
      chunkCache.set(node, { isReferenceDefinition, referencedKeys, chunks: relative })
    }
    if (baseOffset === 0) return relative
    return shiftChunks(relative, baseOffset)
  }

  function collectChanges(
    doc: Plot.Doc,
    range: PositionRange,
    options: InlineMarkOptions | undefined,
    references: ReferenceDefinitionIndex,
    changedKeys: ReadonlySet<string>,
    singleParagraph: boolean,
  ): ChangeSet.Change[] {
    const allChanges: ChangeSet.Change[] = []

    const visit = (node: Node, pos: number, parent: Plot | null, index: number): boolean => {
      if (!node.isPlot) return false
      if (node.type === MeowdownCodeBlock) return false
      if (!node.isTextblock) return true
      if (node.content.length === 0) return false

      const cached = chunkCache.get(node)
      const touchesRange = pos <= range.to && pos + node.length >= range.from
      const dependsOnChange = cached == null || setsIntersect(cached.referencedKeys, changedKeys)
      if (!touchesRange && !dependsOnChange) return false

      const blockContentStart = pos + 1
      const nodeChunks = chunksForTextblock(
        node,
        blockContentStart,
        options,
        references,
        changedKeys,
        !singleParagraph && isReferenceDefinitionNode(node, parent, index),
      )
      const blockChanges = diffBlockMarks(node, blockContentStart, nodeChunks)
      if (blockChanges.length > 0) {
        allChanges.push(...blockChanges)
      }
      return false
    }

    if (changedKeys.size === 0) {
      doc.iterate(range.from, range.to, visit)
    } else {
      doc.iterate(visit)
    }
    return allChanges
  }

  const extender = Transaction.extender.of((tr) => {
    try {
      if (tr.annotation(Transaction.remote) || tr.annotation(inlineMarksAppliedAnnotation)) {
        return null
      }

      const restyle = tr.effects.some((effect) => effect.is(restyleInlineMarksEffect))
      const trigger = tr.effects.some((effect) => effect.is(triggerInlineMarksEffect))
      const configChanged = tr.effects.some((effect) => effect.is(updateEditorConfigEffect))
      if (!restyle && !trigger && !configChanged && !tr.docChanged) return null

      const prevField = tr.startState.field(inlineMarkField, false)
      const options = getEffectiveOptions(tr, getOptions)
      let singleParagraph = isSingleParagraphState(tr.startState)
      for (const effect of tr.effects) {
        if (effect.is(updateEditorConfigEffect) && effect.value.singleParagraph != null) {
          singleParagraph = !!effect.value.singleParagraph
        }
      }

      const externalDefinitions = options?.referenceDefinitions
      const references =
        prevField == null ||
        singleParagraph ||
        externalDefinitions !== prevField.externalDefinitions ||
        (externalDefinitions && tr.docChanged)
          ? collectReferences(tr.newDoc, externalDefinitions, singleParagraph)
          : updateReferenceDefinitions(prevField.references, tr, tr.newDoc)

      const changedKeys = restyle
        ? (prevField?.pendingReferenceKeys ?? emptyReferenceKeys)
        : emptyReferenceKeys
      const range = restyle
        ? { from: 0, to: 0 }
        : trigger || configChanged
          ? { from: 0, to: tr.newDoc.length }
          : computeAffectedRange(tr)

      const changes = collectChanges(
        tr.newDoc,
        range,
        options,
        references,
        changedKeys,
        singleParagraph,
      )
      if (changes.length === 0) return null

      return {
        changes,
        sequential: true,
        annotations: tr.docChanged
          ? inlineMarksAppliedAnnotation.of(true)
          : [inlineMarksAppliedAnnotation.of(true), Transaction.addToHistory.of(false)],
      }
    } catch (error) {
      if (typeof reportError === 'function') {
        reportError(error)
      } else {
        console.error(error)
      }
      return null
    }
  })

  const viewPlugin = Wordgard.Plugin.define((wg) => {
    const controller = new AbortController()

    const flush = (currentWg: Wordgard): void => {
      if (!currentWg.connected) return
      if ((currentWg.state.field(inlineMarkField, false)?.pendingReferenceKeys.size ?? 0) === 0) {
        return
      }
      currentWg.dispatch({ effects: restyleInlineMarksEffect.of(null) })
    }
    const scheduleFlush = debounce(flush, RESTYLE_DEBOUNCE_MS, { signal: controller.signal })

    let initialized = false
    const triggerInitial = (currentWg: Wordgard): void => {
      if (initialized) return
      initialized = true
      try {
        currentWg.dispatch({ effects: triggerInlineMarksEffect.of(null) })
      } catch (error) {
        reportError(error)
      }
    }

    triggerInitial(wg)

    return {
      connect(currentWg) {
        triggerInitial(currentWg)
      },
      update(update) {
        const current = update.state.field(inlineMarkField, false)
        if ((current?.pendingReferenceKeys.size ?? 0) === 0) return
        if (update.startState.field(inlineMarkField, false) !== current) {
          scheduleFlush(update.editor)
        }
      },
      disconnect() {
        controller.abort()
      },
      remove() {
        controller.abort()
      },
    }
  })

  return [inlineMarkField, extender, viewPlugin]
}
