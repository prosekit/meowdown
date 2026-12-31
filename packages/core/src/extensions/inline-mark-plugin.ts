import { debounce } from '@ocavue/utils'
import type { Plot, Pos } from 'wordgard/doc'
import { Decoration, Wordgard } from 'wordgard/editor'
import { GardState, Transaction } from 'wordgard/state'

import { getEditorConfig } from './editor-config.ts'
import type { EditorConfig } from './editor-config-types.ts'
import { getMarkBuilders, type InlineMark } from './inline-mark.ts'
import { getMarkWrapper, type MdPackAttrs } from './inline-marks.ts'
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
import { Cell, HeaderCell, Heading, Paragraph } from './schema.ts'

const RESTYLE_DEBOUNCE_MS = 200

const restyleEffect = /* @__PURE__ */ Transaction.Effect.define<null>()

interface CachedChunks {
  readonly isReferenceDefinition: boolean
  readonly referencedKeys: ReadonlySet<string>
  readonly chunks: readonly MarkChunk[]
}

type ChunkCache = WeakMap<Plot, CachedChunks>

interface InlineState {
  readonly config: Readonly<EditorConfig>
  /**
   * The definitions in the document, plus the definitions from the host.
   */
  readonly references: ReferenceDefinitionIndex
  /**
   * The definitions that the current chunks were parsed with.
   */
  readonly styledDefinitions: ReferenceDefinitions
  readonly pendingReferenceKeys: ReadonlySet<string>
  /**
   * Chunks per textblock, with offsets from the start of the textblock content.
   */
  readonly cache: ChunkCache
  readonly decorations: Decoration.Range.Set
}

const emptyReferenceKeys: ReadonlySet<string> = new Set()
const emptyChunks: readonly MarkChunk[] = []

const INLINE_CONFIG_KEYS = [
  'resolveFileLink',
  'resolveWikiEmbed',
  'resolveWikilink',
  'singleParagraph',
] as const satisfies ReadonlyArray<keyof EditorConfig>

/**
 * Test instrumentation: `chunkCacheParses` / `chunkCacheHits` count
 * parses we did and parses we avoided. Exposed via `getCacheStats` /
 * `resetCacheStats` for spy tests; never read in production code.
 */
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

/**
 * Whether inline Markdown marks apply to the content of `node`.
 */
export function isInlineMarkTextblock(node: Plot): boolean {
  const type = node.type
  return (
    type === Paragraph.type || type === Heading || type === Cell.type || type === HeaderCell.type
  )
}

function collectReferences(doc: Plot, config: Readonly<EditorConfig>): ReferenceDefinitionIndex {
  const local: ReferenceDefinitionIndex = config.singleParagraph
    ? { nodes: new Set<Plot>(), definitions: new Map() }
    : collectReferenceDefinitions(doc)
  const external = config.referenceDefinitions
  return external
    ? { nodes: local.nodes, definitions: new Map([...external, ...local.definitions]) }
    : local
}

function definitionsEqual(
  left: ReferenceDefinition | undefined,
  right: ReferenceDefinition | undefined,
): boolean {
  return left?.href === right?.href && left?.title === right?.title
}

function getChangedReferenceKeys(
  previous: ReferenceDefinitions,
  current: ReferenceDefinitions,
): ReadonlySet<string> {
  const changed = new Set<string>()
  for (const [key, definition] of previous) {
    if (!definitionsEqual(definition, current.get(key))) changed.add(key)
  }
  for (const [key, definition] of current) {
    if (!definitionsEqual(definition, previous.get(key))) changed.add(key)
  }
  return changed
}

function setsIntersect(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  for (const value of left) {
    if (right.has(value)) return true
  }
  return false
}

function parseTextblock(
  node: Plot,
  isReferenceDefinition: boolean,
  config: Readonly<EditorConfig>,
  definitions: ReferenceDefinitions,
  cache: ChunkCache,
): readonly MarkChunk[] {
  if (node.contentLength === 0) return emptyChunks
  const cached = cache.get(node)
  if (cached?.isReferenceDefinition === isReferenceDefinition) {
    chunkCacheHits++
    return cached.chunks
  }
  chunkCacheParses++
  const referencedKeys = new Set<string>()
  const chunks = inlineTextToMarkChunksWithContext(
    getMarkBuilders(),
    node.textContent(),
    config satisfies InlineMarkOptions,
    { referenceDefinitions: definitions, isReferenceDefinition, referencedKeys },
  )
  cache.set(node, { isReferenceDefinition, referencedKeys, chunks })
  return chunks
}

function getChunks(
  value: InlineState,
  node: Plot,
  parent: Plot | null,
  index: number,
): readonly MarkChunk[] {
  const isReferenceDefinition =
    !value.config.singleParagraph && isReferenceDefinitionNode(node, parent, index)
  return parseTextblock(
    node,
    isReferenceDefinition,
    value.config,
    value.styledDefinitions,
    value.cache,
  )
}

type AddRange = (decoration: Decoration.Range, from: number, to: number) => void

interface OpenWrapper {
  readonly mark: InlineMark
  readonly from: number
  readonly depth: number
  readonly slot: number
}

const wrapperCache = new WeakMap<InlineMark, Map<string, Decoration.Range>>()

function getWrapperDecoration(mark: InlineMark, depth: number, slot: number): Decoration.Range {
  let byDepth = wrapperCache.get(mark)
  if (!byDepth) wrapperCache.set(mark, (byDepth = new Map()))
  const cacheKey = `${depth}:${slot}`
  let decoration = byDepth.get(cacheKey)
  if (!decoration) {
    const { tagName, attributes, rank } = getMarkWrapper(mark, depth)
    decoration = Decoration.Range.wrapper(tagName, {
      attributes: slot === 0 ? attributes : { ...attributes, 'data-slot': String(slot) },
      rank,
      scope: 'all',
    })
    byDepth.set(cacheKey, decoration)
  }
  return decoration
}

interface PendingRange {
  readonly decoration: Decoration.Range
  readonly from: number
  readonly to: number
  readonly order: number
}

// One wrapper covers every adjacent chunk that carries an equal mark at the
// same nesting position, so that a unit renders as one element.
function addChunkDecorations(chunks: readonly MarkChunk[], offset: number, add: AddRange): void {
  const pending: PendingRange[] = []
  let open: OpenWrapper[] = []
  let previousEnd = -1
  let order = 0
  // The last closed pack of each depth. Wordgard renders adjacent wrappers with
  // equal attributes as one element, so a pack takes another slot than the pack
  // of the same kind that it touches.
  const closedPacks: Array<{ end: number; key: string; slot: number } | undefined> = []
  const close = (keep: number, end: number): void => {
    for (let i = open.length - 1; i >= keep; i--) {
      const { mark, from, depth, slot } = open[i]
      if (mark.type.name === 'mdPack') {
        closedPacks[depth] = { end, key: (mark.attrs as MdPackAttrs).key, slot }
      }
      pending.push({
        decoration: getWrapperDecoration(mark, depth, slot),
        from: from + offset,
        to: end + offset,
        order: order++,
      })
    }
    open = open.slice(0, keep)
  }
  for (const [from, to, marks] of chunks) {
    let keep = 0
    if (from === previousEnd) {
      while (keep < open.length && keep < marks.length && open[keep].mark.eq(marks[keep])) keep++
    }
    close(keep, previousEnd)
    for (const mark of marks.slice(keep)) {
      const depth = open.filter((item) => item.mark.type.name === 'mdPack').length
      let slot = 0
      if (mark.type.name === 'mdPack') {
        const previous = closedPacks[depth]
        const touches = previous?.end === from && previous.key === (mark.attrs as MdPackAttrs).key
        if (touches && previous.slot === 0) slot = 1
      }
      open.push({ mark, from, depth, slot })
    }
    previousEnd = to
  }
  close(0, previousEnd)
  pending.sort(
    (left, right) => left.from - right.from || right.to - left.to || left.order - right.order,
  )
  for (const { decoration, from, to } of pending) add(decoration, from, to)
}

function buildDecorations(
  value: Omit<InlineState, 'decorations'>,
  doc: Plot,
  from: number,
  to: number,
  add: AddRange,
): void {
  const state = value as InlineState
  doc.iterate(from, to, (node, position, parent, index) => {
    if (!node.isPlot) return false
    if (!node.isTextblock) return true
    if (isInlineMarkTextblock(node)) {
      addChunkDecorations(getChunks(state, node, parent, index), position + 1, add)
    }
    return false
  })
}

function createInlineState(state: GardState): InlineState {
  const config = getEditorConfig(state)
  const references = collectReferences(state.doc, config)
  const value = {
    config,
    references,
    styledDefinitions: references.definitions,
    pendingReferenceKeys: emptyReferenceKeys,
    cache: new WeakMap<Plot, CachedChunks>(),
  }
  const doc = state.doc
  return {
    ...value,
    decorations: Decoration.Range.set((add) => {
      buildDecorations(value, doc, 0, doc.contentLength, add)
    }),
  }
}

function isInlineConfigEqual(left: Readonly<EditorConfig>, right: Readonly<EditorConfig>): boolean {
  return left === right || INLINE_CONFIG_KEYS.every((key) => left[key] === right[key])
}

function addUpdateRange(ranges: number[], from: number, to: number): void {
  const last = ranges.length - 1
  if (last >= 0 && ranges[last] >= from) {
    ranges[last] = Math.max(ranges[last], to)
  } else {
    ranges.push(from, to)
  }
}

function updateInlineState(value: InlineState, transaction: Transaction): InlineState {
  const config = getEditorConfig(transaction.state)
  const doc = transaction.newDoc
  if (!isInlineConfigEqual(config, value.config)) return createInlineState(transaction.state)

  const externalChanged = config.referenceDefinitions !== value.config.referenceDefinitions
  const references =
    externalChanged || (config.referenceDefinitions && transaction.docChanged)
      ? collectReferences(doc, config)
      : config.singleParagraph
        ? value.references
        : updateReferenceDefinitions(value.references, transaction, doc)

  let { styledDefinitions, pendingReferenceKeys, cache } = value
  if (references !== value.references) {
    const changedKeys = getChangedReferenceKeys(styledDefinitions, references.definitions)
    pendingReferenceKeys = changedKeys.size === 0 ? emptyReferenceKeys : changedKeys
  }

  const restyle =
    pendingReferenceKeys.size > 0 &&
    (externalChanged || transaction.effects.some((effect) => effect.is(restyleEffect)))
  if (!restyle && !transaction.docChanged && references === value.references) {
    return config === value.config ? value : { ...value, config }
  }

  const next = { config, references, styledDefinitions, pendingReferenceKeys, cache }
  if (restyle) {
    // A textblock that reads a changed definition needs a new parse. The
    // other textblocks keep their cache entry.
    const staleKeys = pendingReferenceKeys
    next.styledDefinitions = references.definitions
    next.pendingReferenceKeys = emptyReferenceKeys
    const previousCache = cache
    next.cache = cache = new WeakMap<Plot, CachedChunks>()
    doc.iterate((node) => {
      if (!node.isPlot) return false
      if (!node.isTextblock) return true
      const cached = previousCache.get(node)
      if (cached && !setsIntersect(cached.referencedKeys, staleKeys)) cache.set(node, cached)
      return false
    })
    return {
      ...next,
      decorations: Decoration.Range.set((add) => {
        buildDecorations(next, doc, 0, doc.contentLength, add)
      }),
    }
  }

  if (!transaction.docChanged) return { ...next, decorations: value.decorations }

  // Based on `decoratePlots`:
  // https://code.haverbeke.berlin/wordgard/wordgard/src/tag/0.8.0/src/editor/plotdeco.ts
  const updateRanges: number[] = []
  transaction.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    let from = fromB
    let to = toB
    const startDoc = transaction.startState.doc
    for (
      let scan: Pos.Plot | null = startDoc.resolve(toA).parent;
      scan?.parent;
      scan = scan.parent
    ) {
      if (scan.node.isTextblock && scan.before >= fromA) {
        to = Math.max(to, transaction.changes.mapPos(scan.after, 1))
      }
    }
    doc.iterate(fromB, toB, (node, position) => {
      if (!node.isPlot) return false
      if (!node.isTextblock) return true
      from = Math.min(from, position)
      to = Math.max(to, position + node.length)
      return false
    })
    addUpdateRange(updateRanges, from, to)
  })
  // `RangeSet.map` in wordgard 0.8.0 calls the `add` of a replacement once per
  // layer of the set, so nested ranges come out duplicated. Clear the ranges
  // with `map`, then add the new decorations with `modify`.
  // TODO: Pass `add` in the replacement when Wordgard fixes this.
  const replace: Array<{ from: number; to: number }> = []
  for (let i = 0; i < updateRanges.length; i += 2) {
    replace.push({ from: updateRanges[i], to: updateRanges[i + 1] })
  }
  const decorations = value.decorations.map(transaction.changes, replace).modify({
    add: (add) => {
      for (const { from, to } of replace) buildDecorations(next, doc, from, to, add)
    },
  })
  return { ...next, decorations }
}

const inlineField: GardState.Field<InlineState> = /* @__PURE__ */ GardState.Field.define({
  name: 'meowdown-inline-marks',
  create: createInlineState,
  update: updateInlineState,
  provide: (field) => Decoration.Range.source.of((state) => state.field(field).decorations),
})

const headlessStates = new WeakMap<Plot, InlineState>()

function getInlineState(state: GardState): InlineState {
  const value = state.field(inlineField, false)
  if (value) return value
  let headless = headlessStates.get(state.doc)
  if (!headless) headlessStates.set(state.doc, (headless = createInlineState(state)))
  return headless
}

/**
 * The inline mark chunks of one textblock. Offsets count from the start of the
 * textblock content.
 */
export function getTextblockChunks(state: GardState, textblock: Pos.Plot): readonly MarkChunk[] {
  return getTextblockNodeChunks(
    state,
    textblock.node,
    textblock.parent?.node ?? null,
    textblock.index,
  )
}

/**
 * Like {@link getTextblockChunks}, for a walk over the document that already
 * knows the parent and the index of the textblock.
 */
export function getTextblockNodeChunks(
  state: GardState,
  node: Plot,
  parent: Plot | null,
  index: number,
): readonly MarkChunk[] {
  if (!isInlineMarkTextblock(node)) return emptyChunks
  return getChunks(getInlineState(state), node, parent, index)
}

/**
 * Apply the changed reference definitions to the text that reads them.
 *
 * @internal
 */
export function flushPendingRestyle(view: Pick<Wordgard, 'state' | 'dispatch'>): void {
  if (getInlineState(view.state).pendingReferenceKeys.size > 0) {
    view.dispatch({
      effects: restyleEffect.of(null),
      annotations: Transaction.addToHistory.of(false),
    })
  }
}

const restylePlugin = /* @__PURE__ */ Wordgard.Plugin.define(() => {
  const controller = new AbortController()
  const scheduleFlush = debounce(flushPendingRestyle, RESTYLE_DEBOUNCE_MS, {
    signal: controller.signal,
  })
  return {
    update: (update) => {
      const current = update.state.field(inlineField, false)
      if (!current || current.pendingReferenceKeys.size === 0) return
      if (update.startState.field(inlineField, false) !== current) scheduleFlush(update.editor)
    },
    remove: () => controller.abort(),
  }
})

export function defineInlineMarkPlugin(): GardState.Extension {
  return [inlineField, restylePlugin.extension]
}
