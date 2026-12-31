import { debounce } from '@ocavue/utils'
import type { Plot, Pos } from 'wordgard/doc'
import { Decoration, Wordgard } from 'wordgard/editor'
import { PointSet } from 'wordgard/set'
import { GardState, Transaction } from 'wordgard/state'

import { guardFieldCreate, guardFieldUpdate } from '../utils/guard-extension.ts'
import type { PositionRange } from '../utils/range.ts'

import type { EditorConfig } from './editor-config-types.ts'
import { getEditorConfig } from './editor-config.ts'
import { getMarkBuilders, type InlineMark } from './inline-mark.ts'
import { getMarkWrapper, type MdPackAttrs } from './inline-marks.ts'
import {
  inlineTextToMarkChunksWithContext,
  type InlineMarkOptions,
} from './inline-text-to-mark-chunks.ts'
import type { MarkChunk } from './mark-chunk.ts'
import { isMarkOfType } from './mark-names.ts'
import {
  collectReferenceDefinitions,
  isIndexedReferenceDefinition,
  isReferenceDefinitionNode,
  updateReferenceDefinitions,
  type ReferenceDefinition,
  type ReferenceDefinitionIndex,
  type ReferenceDefinitions,
} from './reference-links.ts'
import { Cell, HeaderCell, Heading, Paragraph } from './schema.ts'

const RESTYLE_DEBOUNCE_MS = 200

const restyleEffect = /* @__PURE__ */ Transaction.Effect.define<null>()

/**
 * The parsed inline content of one textblock. It sits at the start of the
 * textblock content.
 */
class InlineContent implements PointSet.Value {
  readonly side = 0
  readonly trackMode = undefined
  readonly node: Plot
  readonly referencedKeys: ReadonlySet<string>
  /**
   * Offsets count from the start of the textblock content.
   */
  readonly chunks: readonly MarkChunk[]

  constructor(node: Plot, referencedKeys: ReadonlySet<string>, chunks: readonly MarkChunk[]) {
    this.node = node
    this.referencedKeys = referencedKeys
    this.chunks = chunks
  }

  eq(other: PointSet.Value): boolean {
    return this === other
  }
}

type PlacedContent = [content: InlineContent, start: number]

/**
 * A part of the document that was parsed again. It covers complete textblocks,
 * and `add` holds the ones that have marks or read a reference definition.
 */
export interface ParsedRange extends PositionRange {
  readonly add: readonly PlacedContent[]
}

interface InlineState {
  readonly config: Readonly<EditorConfig>
  /**
   * The definitions in the document.
   */
  readonly localReferences: ReferenceDefinitionIndex
  /**
   * The definitions in the document, plus the definitions from the host.
   */
  readonly definitions: ReferenceDefinitions
  /**
   * The definitions that the current chunks were parsed with.
   */
  readonly styledDefinitions: ReferenceDefinitions
  readonly pendingReferenceKeys: ReadonlySet<string>
  /**
   * The textblocks that have marks or read a reference definition.
   */
  readonly contents: PointSet<InlineContent>
  /**
   * The parts of the document that the last update parsed again, sorted.
   */
  readonly parsedRanges: readonly ParsedRange[]
  readonly decorations: Decoration.Range.Set
}

const emptyReferences: ReferenceDefinitionIndex = { definitions: new Map(), nodes: new Map() }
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

function mergeDefinitions(
  local: ReferenceDefinitionIndex,
  config: Readonly<EditorConfig>,
): ReferenceDefinitions {
  const external = config.referenceDefinitions
  return external ? new Map([...external, ...local.definitions]) : local.definitions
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

function parseContent(
  node: Plot,
  isReferenceDefinition: boolean,
  config: Readonly<EditorConfig>,
  definitions: ReferenceDefinitions,
): InlineContent {
  chunkCacheParses++
  const referencedKeys = new Set<string>()
  const chunks = inlineTextToMarkChunksWithContext(
    getMarkBuilders(),
    node.textContent(),
    config satisfies InlineMarkOptions,
    { referenceDefinitions: definitions, isReferenceDefinition, referencedKeys },
  )
  return new InlineContent(node, referencedKeys, chunks)
}

interface ParseContext {
  readonly config: Readonly<EditorConfig>
  readonly localReferences: ReferenceDefinitionIndex
  readonly styledDefinitions: ReferenceDefinitions
}

function parseRange(doc: Plot, { from, to }: PositionRange, context: ParseContext): ParsedRange {
  const { config, localReferences, styledDefinitions } = context
  const add: PlacedContent[] = []
  doc.iterate(from, to, (node, position, parent, index) => {
    if (!node.isPlot) return false
    if (!node.isTextblock) return true
    if (node.contentLength > 0 && isInlineMarkTextblock(node)) {
      const isDefinition = isIndexedReferenceDefinition(localReferences, node, parent, index)
      const content = parseContent(node, isDefinition, config, styledDefinitions)
      if (content.chunks.length > 0 || content.referencedKeys.size > 0) {
        add.push([content, position + 1])
      }
    }
    return false
  })
  return { from, to, add }
}

type AddRange = (decoration: Decoration.Range, from: number, to: number) => void

interface OpenWrapper {
  readonly mark: InlineMark
  readonly from: number
  readonly depth: number
  readonly slot: number
}

const sharedWrappers = new Map<string, Decoration.Range>()

/**
 * The key of the wrapper that every equal mark shares, or `undefined` when the
 * wrapper depends on the text of the document.
 */
function getSharedWrapperKey(mark: InlineMark, depth: number, slot: number): string | undefined {
  if (isMarkOfType(mark, 'mdLinkText')) return undefined
  if (!isMarkOfType(mark, 'mdPack')) return mark.type.name
  return `${(mark.attrs as MdPackAttrs).key}:${depth}:${slot}`
}

function createWrapperDecoration(mark: InlineMark, depth: number, slot: number): Decoration.Range {
  const { tagName, attributes, rank } = getMarkWrapper(mark, depth)
  return Decoration.Range.wrapper(tagName, {
    attributes: slot === 0 ? attributes : { ...attributes, 'data-slot': String(slot) },
    rank,
    scope: 'all',
  })
}

function getWrapperDecoration(mark: InlineMark, depth: number, slot: number): Decoration.Range {
  const key = getSharedWrapperKey(mark, depth, slot)
  if (key == null) return createWrapperDecoration(mark, depth, slot)
  let decoration = sharedWrappers.get(key)
  if (!decoration) {
    decoration = createWrapperDecoration(mark, depth, slot)
    sharedWrappers.set(key, decoration)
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
      if (isMarkOfType(mark, 'mdPack')) {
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
      const depth = open.filter((item) => isMarkOfType(item.mark, 'mdPack')).length
      let slot = 0
      if (isMarkOfType(mark, 'mdPack')) {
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

function addDecorations(ranges: readonly ParsedRange[], add: AddRange): void {
  for (const range of ranges) {
    for (const [{ chunks }, start] of range.add) addChunkDecorations(chunks, start, add)
  }
}

function createInlineState(state: GardState): InlineState {
  const config = getEditorConfig(state)
  const { doc } = state
  const localReferences = config.singleParagraph
    ? emptyReferences
    : collectReferenceDefinitions(doc)
  const definitions = mergeDefinitions(localReferences, config)
  const context = { config, localReferences, styledDefinitions: definitions }
  const parsedRange = parseRange(doc, { from: 0, to: doc.contentLength }, context)
  return {
    ...context,
    definitions,
    pendingReferenceKeys: emptyReferenceKeys,
    parsedRanges: [parsedRange],
    contents: PointSet.create(parsedRange.add),
    decorations: Decoration.Range.set((add) => addDecorations([parsedRange], add)),
  }
}

function isInlineConfigEqual(left: Readonly<EditorConfig>, right: Readonly<EditorConfig>): boolean {
  return left === right || INLINE_CONFIG_KEYS.every((key) => left[key] === right[key])
}

function addUpdateRange(ranges: PositionRange[], from: number, to: number): void {
  const last = ranges.at(-1)
  if (last && last.to >= from) {
    ranges[ranges.length - 1] = { from: last.from, to: Math.max(last.to, to) }
  } else {
    ranges.push({ from, to })
  }
}

/**
 * The textblocks that `transaction` touched, as sorted ranges in the new
 * document. `margin` also includes the textblocks at that distance.
 *
 * Based on `decoratePlots`:
 * https://code.haverbeke.berlin/wordgard/wordgard/src/tag/0.8.0/src/editor/plotdeco.ts
 */
function getChangedTextblockRanges(transaction: Transaction, margin: number): PositionRange[] {
  const { changes, newDoc, startState } = transaction
  const ranges: PositionRange[] = []
  changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    let from = fromB
    let to = toB
    for (
      let scan: Pos.Plot | null = startState.doc.resolve(toA).parent;
      scan?.parent;
      scan = scan.parent
    ) {
      if (scan.node.isTextblock && scan.before >= fromA) {
        to = Math.max(to, changes.mapPos(scan.after, 1))
      }
    }
    newDoc.iterate(
      Math.max(0, fromB - margin),
      Math.min(newDoc.contentLength, toB + margin),
      (node, position) => {
        if (!node.isPlot) return false
        if (!node.isTextblock) return true
        from = Math.min(from, position)
        to = Math.max(to, position + node.length)
        return false
      },
    )
    addUpdateRange(ranges, from, to)
  })
  return ranges
}

/**
 * The textblocks that read one of the changed definitions.
 */
function getStaleRanges(
  contents: PointSet<InlineContent>,
  staleKeys: ReadonlySet<string>,
): PositionRange[] {
  const ranges: PositionRange[] = []
  for (const cursor = contents.cursor(); cursor.value; cursor.next()) {
    const { node, referencedKeys } = cursor.value
    if (referencedKeys.size === 0 || !setsIntersect(referencedKeys, staleKeys)) continue
    const from = cursor.from - 1
    addUpdateRange(ranges, from, from + node.length)
  }
  return ranges
}

function mergeRanges(
  left: readonly PositionRange[],
  right: readonly PositionRange[],
): readonly PositionRange[] {
  if (left.length === 0) return right
  if (right.length === 0) return left
  const merged: PositionRange[] = []
  const sorted = [...left, ...right].sort((first, second) => first.from - second.from)
  for (const { from, to } of sorted) addUpdateRange(merged, from, to)
  return merged
}

function updateInlineState(value: InlineState, transaction: Transaction): InlineState {
  const config = getEditorConfig(transaction.state)
  const { changes, docChanged, newDoc: doc } = transaction
  if (!isInlineConfigEqual(config, value.config)) return createInlineState(transaction.state)

  const localReferences = config.singleParagraph
    ? value.localReferences
    : updateReferenceDefinitions(value.localReferences, transaction, doc)
  const localChanged = localReferences !== value.localReferences
  const externalChanged = config.referenceDefinitions !== value.config.referenceDefinitions

  let { definitions, styledDefinitions, pendingReferenceKeys } = value
  if (localChanged || externalChanged) {
    definitions = mergeDefinitions(localReferences, config)
    const changedKeys = getChangedReferenceKeys(styledDefinitions, definitions)
    pendingReferenceKeys = changedKeys.size === 0 ? emptyReferenceKeys : changedKeys
  }

  const restyle =
    pendingReferenceKeys.size > 0 &&
    (externalChanged || transaction.effects.some((effect) => effect.is(restyleEffect)))
  if (!restyle && !docChanged) {
    return config === value.config
      ? value
      : { ...value, config, definitions, pendingReferenceKeys, parsedRanges: [] }
  }

  // A change beside a textblock can decide whether it is a definition.
  const changedRanges = docChanged
    ? getChangedTextblockRanges(transaction, localChanged ? 1 : 0)
    : []
  let contents: PointSet<InlineContent>
  let parsedRanges: readonly ParsedRange[]
  if (restyle) {
    contents = value.contents.map(changes, changedRanges)
    const staleRanges = getStaleRanges(contents, pendingReferenceKeys)
    styledDefinitions = definitions
    pendingReferenceKeys = emptyReferenceKeys
    const context = { config, localReferences, styledDefinitions }
    parsedRanges = mergeRanges(changedRanges, staleRanges).map((range) => {
      return parseRange(doc, range, context)
    })
    contents = contents.modify({ replace: parsedRanges })
  } else {
    const context = { config, localReferences, styledDefinitions }
    parsedRanges = changedRanges.map((range) => parseRange(doc, range, context))
    contents = value.contents.map(changes, parsedRanges)
  }

  // `RangeSet.map` in wordgard 0.8.0 calls the `add` of a replacement once per
  // layer of the set, so nested ranges come out duplicated. Clear the ranges
  // with `map`, then add the new decorations with `modify`.
  // TODO: Pass `add` in the replacement when Wordgard fixes this.
  const cleared = parsedRanges.map(({ from, to }) => ({ from, to }))
  const decorations = value.decorations
    .map(changes, cleared)
    .modify({ add: (add) => addDecorations(parsedRanges, add) })
  return {
    config,
    localReferences,
    definitions,
    styledDefinitions,
    pendingReferenceKeys,
    contents,
    parsedRanges,
    decorations,
  }
}

const INLINE_FEATURE = 'parse the inline marks'

function createEmptyInlineState(state: GardState): InlineState {
  const config = getEditorConfig(state)
  const localReferences = config.singleParagraph
    ? emptyReferences
    : collectReferenceDefinitions(state.doc)
  const definitions = mergeDefinitions(localReferences, config)
  return {
    config,
    localReferences,
    definitions,
    styledDefinitions: definitions,
    pendingReferenceKeys: emptyReferenceKeys,
    contents: PointSet.create<InlineContent>([]),
    parsedRanges: [],
    decorations: Decoration.Range.none,
  }
}

// Every textblock keeps the marks from before the transaction.
function mapInlineState(value: InlineState, { state, changes }: Transaction): InlineState {
  return {
    ...createEmptyInlineState(state),
    contents: value.contents.map(changes),
    decorations: value.decorations.map(changes),
  }
}

const inlineField: GardState.Field<InlineState> = /* @__PURE__ */ GardState.Field.define({
  name: 'meowdown-inline-marks',
  create: guardFieldCreate(INLINE_FEATURE, createInlineState, createEmptyInlineState),
  update: guardFieldUpdate(INLINE_FEATURE, updateInlineState, mapInlineState),
  provide: (field) => Decoration.Range.source.of((state) => state.field(field).decorations),
})

// A state without the editor extension has no parsed content.
function parseHeadlessContent(
  state: GardState,
  node: Plot,
  parent: Plot | null,
  index: number,
  definitions: ReferenceDefinitions,
): readonly MarkChunk[] {
  if (node.contentLength === 0 || !isInlineMarkTextblock(node)) return emptyChunks
  const config = getEditorConfig(state)
  const isDefinition = !config.singleParagraph && isReferenceDefinitionNode(node, parent, index)
  return parseContent(node, isDefinition, config, definitions).chunks
}

function collectHeadlessDefinitions(state: GardState): ReferenceDefinitions {
  const config = getEditorConfig(state)
  const local = config.singleParagraph ? emptyReferences : collectReferenceDefinitions(state.doc)
  return mergeDefinitions(local, config)
}

/**
 * The inline mark chunks of one textblock. Offsets count from the start of the
 * textblock content.
 */
export function getTextblockChunks(state: GardState, textblock: Pos.Plot): readonly MarkChunk[] {
  const value = state.field(inlineField, false)
  if (!value) {
    const parent = textblock.parent?.node ?? null
    const definitions = collectHeadlessDefinitions(state)
    return parseHeadlessContent(state, textblock.node, parent, textblock.index, definitions)
  }
  const content = value.contents.at(textblock.start)
  if (!content) return emptyChunks
  chunkCacheHits++
  return content.chunks
}

/**
 * Visit the chunks of every textblock that touches the range and has marks, in
 * document order. `start` is the document position of the textblock content.
 */
export function forEachTextblockChunks(
  state: GardState,
  from: number,
  to: number,
  visit: (chunks: readonly MarkChunk[], start: number) => void,
): void {
  const value = state.field(inlineField, false)
  if (!value) {
    const definitions = collectHeadlessDefinitions(state)
    state.doc.iterate(from, to, (node, position, parent, index) => {
      if (!node.isPlot) return false
      if (!node.isTextblock) return true
      visit(parseHeadlessContent(state, node, parent, index, definitions), position + 1)
      return false
    })
    return
  }
  const first = state.doc.resolve(from).textblockParent?.start ?? from
  const cursor = value.contents.cursor(first)
  while (cursor.value && cursor.from <= to) {
    chunkCacheHits++
    visit(cursor.value.chunks, cursor.from)
    cursor.next()
  }
}

/**
 * The parts of the new document whose inline marks `transaction` parsed again,
 * sorted.
 */
export function getParsedRanges({ startState, state }: Transaction): readonly ParsedRange[] {
  const value = state.field(inlineField, false)
  if (!value || value === startState.field(inlineField, false)) return []
  return value.parsedRanges
}

/**
 * Apply the changed reference definitions to the text that reads them.
 *
 * @internal
 */
export function flushPendingRestyle(view: Pick<Wordgard, 'state' | 'dispatch'>): void {
  const value = view.state.field(inlineField, false)
  if (value && value.pendingReferenceKeys.size > 0) {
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
