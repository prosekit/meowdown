import { isElementLike } from '@ocavue/utils'
import { Decoration, Widget, Wordgard } from 'wordgard/editor'
import { GardState, type Transaction } from 'wordgard/state'

import { ATOM_VIEW_CLASS, ATOM_VIEW_PREVIEW_CLASS } from '../class-names.ts'
import { getEditorConfig } from '../extensions/editor-config.ts'
import { getTextblockNodeChunks } from '../extensions/inline-mark-plugin.ts'
import type { InlineMark } from '../extensions/inline-mark.ts'
import { getChunksAround } from '../extensions/inline-query.ts'
import type { MarkChunk } from '../extensions/mark-chunk.ts'
import { isMarkOfType, type MarkName } from '../extensions/mark-names.ts'

import type { PositionRange } from './range.ts'

/**
 * The first character of an atom's source. It sits before the preview, so that
 * the preview renders inside the element of the unit.
 */
export const ATOM_VIEW_LEAD_CLASS = 'md-atom-view-lead'

/**
 * Between the `mdPack` wrappers and the wrapper of the atom's own mark.
 */
const VIEW_RANK = 45

/**
 * Between the wrapper of the atom's own mark and the wrappers of nested marks.
 */
const CONTENT_RANK = 51

/**
 * The preview sits after the first source character. A position strictly inside
 * the unit cannot be confused with an adjacent unit.
 */
const PREVIEW_OFFSET = 1

/**
 * One whole atom source in the document, for example `[[Note]]`.
 */
export interface AtomUnit extends PositionRange {
  readonly mark: InlineMark
}

/**
 * The rendered part of one atom unit in one editor.
 */
export interface AtomPreview<Attrs extends object> {
  readonly dom: HTMLElement
  /**
   * Show new attributes in the same element. Called only for attributes that
   * `canUpdate` accepted.
   */
  readonly update?: (attrs: Attrs) => void
  /**
   * Called when the element enters a document. It can run again after
   * `disconnect`, because an editor can move to another place.
   */
  readonly connect?: () => void
  /**
   * Called when the element leaves the document. Release listeners and timers.
   */
  readonly disconnect?: () => void
}

/**
 * How to render the units of one atom mark.
 */
export interface AtomViewSpec<Attrs extends object> {
  /**
   * The mark that covers the whole source of a unit.
   */
  name: MarkName
  /**
   * The class of the element around the source and the preview.
   */
  viewClass: string
  /**
   * The class of the element around the source.
   */
  contentClass: string
  /**
   * More attributes for the element around the source.
   */
  contentAttributes?: Readonly<Record<string, string>>
  /**
   * Render the preview of one unit. An error is reported with `reportError`,
   * and the unit then has an empty preview.
   */
  render: (attrs: Attrs, view: Wordgard) => AtomPreview<Attrs>
  /**
   * Whether an edited unit keeps its preview element, which then gets the new
   * attributes through `update`. By default, new attributes render a new
   * preview.
   */
  canUpdate?: (previous: Attrs, next: Attrs) => boolean
  /**
   * Whether the editor handles an event from the preview. Defaults to `true`.
   */
  propagateEvent?: (event: Event) => boolean
}

const unitCache = new WeakMap<readonly MarkChunk[], Map<MarkName, readonly AtomUnit[]>>()

/**
 * The units of `name` in one textblock, with offsets from its content start.
 * Two equal adjacent units stay apart, because their `mdPack` marks differ.
 */
function getAtomUnits(chunks: readonly MarkChunk[], name: MarkName): readonly AtomUnit[] {
  let byName = unitCache.get(chunks)
  if (!byName) {
    byName = new Map<MarkName, readonly AtomUnit[]>()
    unitCache.set(chunks, byName)
  }
  let units = byName.get(name)
  if (!units) byName.set(name, (units = collectAtomUnits(chunks, name)))
  return units
}

function collectAtomUnits(chunks: readonly MarkChunk[], name: MarkName): readonly AtomUnit[] {
  const units: Array<{ from: number; to: number; mark: InlineMark }> = []
  let previousPack: InlineMark | undefined
  for (const [from, to, marks] of chunks) {
    const mark = marks.find((item) => item.type.name === name)
    if (!mark) continue
    const pack = marks.findLast((item) => isMarkOfType(item, 'mdPack'))
    const last = units.at(-1)
    const isSamePack = pack && previousPack ? pack.eq(previousPack) : pack === previousPack
    if (last && last.to === from && last.mark.eq(mark) && isSamePack) {
      last.to = to
    } else {
      units.push({ from, to, mark })
    }
    previousPack = pack
  }
  return units
}

/**
 * Get the unit of `name` that contains `pos`. At the boundary of two units, the
 * unit after `pos` wins.
 */
export function getAtomUnitAt(state: GardState, pos: number, name: MarkName): AtomUnit | undefined {
  if (pos < 0 || pos > state.doc.contentLength) return undefined
  const around = getChunksAround(state, pos)
  if (!around) return undefined
  const offset = pos - around.start
  const units = getAtomUnits(around.chunks, name)
  const unit = units.findLast((item) => item.from <= offset && offset <= item.to)
  return unit && { from: unit.from + around.start, to: unit.to + around.start, mark: unit.mark }
}

/**
 * Get the unit that rendered `element`, which is a preview or an element in it.
 */
export function getAtomUnitForElement(
  view: Wordgard,
  element: Element,
  name: MarkName,
): AtomUnit | undefined {
  const pos = getAtomViewSourcePos(view, element)
  return pos == null ? undefined : getAtomUnitAt(view.state, pos, name)
}

/**
 * The atom view (an image, file, or wiki link) whose source holds `insidePos`,
 * a position inside the unit rather than on its edges.
 */
export function findAtomViewAt(view: Wordgard, insidePos: number): Element | undefined {
  const { node } = view.domAtPos(insidePos, 1)
  const element = isElementLike(node) ? node : node.parentElement
  return element?.closest(`.${ATOM_VIEW_CLASS}`) ?? undefined
}

/**
 * The rendered preview of the atom view whose source holds `insidePos`.
 */
export function findAtomPreviewElement(view: Wordgard, insidePos: number): Element | undefined {
  return findAtomViewAt(view, insidePos)?.querySelector(`.${ATOM_VIEW_PREVIEW_CLASS}`) ?? undefined
}

/**
 * A document position strictly inside the source of the atom view whose preview
 * holds `element`. Use it instead of the position of an event: an event can
 * land on the unit boundary, where a lookup would pick the next adjacent unit.
 */
export function getAtomViewSourcePos(view: Wordgard, element: Element): number | undefined {
  return view.contentDOM.contains(element) ? view.posAtDOM(element, 0) : undefined
}

/**
 * The preview of one unit. Every value for the same preview element shares one
 * `key`, so the editor keeps that element while the attributes change.
 */
interface PreviewValue {
  readonly key: object
  readonly mark: InlineMark
}

interface AtomViewState {
  readonly previews: Decoration.Point.Set
  readonly wrappers: Decoration.Range.Set
  /**
   * The previews that got new attributes in the last change.
   */
  readonly updated: readonly PreviewValue[]
}

interface MountedPreview<Attrs extends object> {
  mark: InlineMark
  readonly preview: AtomPreview<Attrs>
}

/**
 * The textblocks that `transaction` touched, as sorted ranges in the new document.
 */
function getChangedTextblockRanges(transaction: Transaction): PositionRange[] {
  const ranges: PositionRange[] = []
  const { changes, newDoc, startState } = transaction
  changes.iterChangedRanges((_fromA, toA, fromB, toB) => {
    let from = fromB
    let to = toB
    // A textblock whose opening token was replaced can lose its inline marks.
    const oldTextblock = startState.doc.resolve(toA).textblockParent
    if (oldTextblock) to = Math.max(to, changes.mapPos(oldTextblock.end, 1))
    newDoc.iterate(fromB, toB, (node, position) => {
      if (!node.isPlot) return false
      if (!node.isTextblock) return true
      from = Math.min(from, position)
      to = Math.max(to, position + node.length)
      return false
    })
    const last = ranges.at(-1)
    if (last && last.to >= from) last.to = Math.max(last.to, to)
    else ranges.push({ from, to })
  })
  return ranges
}

/**
 * Visit the chunks of every textblock that touches the range. `start` is the
 * document position of the textblock content.
 */
function forEachTextblock(
  state: GardState,
  { from, to }: PositionRange,
  visit: (chunks: readonly MarkChunk[], start: number) => void,
): void {
  state.doc.iterate(from, to, (node, position, parent, index) => {
    if (!node.isPlot) return false
    if (!node.isTextblock) return true
    visit(getTextblockNodeChunks(state, node, parent, index), position + 1)
    return false
  })
}

/**
 * The textblocks that `transaction` parsed again without a document change, as
 * sorted ranges.
 */
function getRestyledTextblockRanges({ startState, state }: Transaction): PositionRange[] {
  const ranges: PositionRange[] = []
  state.doc.iterate((node, position, parent, index) => {
    if (!node.isPlot) return false
    if (!node.isTextblock) return true
    const previous = getTextblockNodeChunks(startState, node, parent, index)
    if (getTextblockNodeChunks(state, node, parent, index) !== previous) {
      ranges.push({ from: position, to: position + node.length })
    }
    return false
  })
  return ranges
}

/**
 * Render every unit of an atom mark as a preview next to its hidden Markdown
 * source. The DOM of `[[Note]]`:
 *
 * ```html
 * <span class="{viewClass}">
 *   <span class="md-wikilink">
 *     <span class="md-atom-view-lead">[</span>
 *     {preview.dom}
 *     <span class="{contentClass}">[Note]]</span>
 *   </span>
 * </span>
 * ```
 *
 * `style.css` hides the lead and the content. The preview element stays the
 * same until its unit goes away or gets attributes that `canUpdate` rejects.
 */
export function defineAtomView<Attrs extends object>(
  spec: AtomViewSpec<Attrs>,
): GardState.Extension {
  const mountedByView = new WeakMap<Wordgard, WeakMap<object, MountedPreview<Attrs>>>()
  const previewByElement = new WeakMap<Element | Text, AtomPreview<Attrs>>()

  const widget = Widget.define<PreviewValue>({
    render: (value, view) => {
      let preview: AtomPreview<Attrs>
      try {
        preview = spec.render(value.mark.attrs as Attrs, view)
      } catch (error) {
        reportError(error)
        return document.createElement('span')
      }
      let mounted = mountedByView.get(view)
      if (!mounted) mountedByView.set(view, (mounted = new WeakMap()))
      mounted.set(value.key, { mark: value.mark, preview })
      previewByElement.set(preview.dom, preview)
      return preview.dom
    },
    eq: (left, right) => left.key === right.key,
    connect: (_value, element) => runGuarded(() => previewByElement.get(element)?.connect?.()),
    disconnect: (_value, element) => {
      runGuarded(() => previewByElement.get(element)?.disconnect?.())
    },
    propagateEvent: spec.propagateEvent ?? true,
  })

  const valueByDecoration = new WeakMap<Decoration.Point, PreviewValue>()

  const createPreviewDecoration = (value: PreviewValue): Decoration.Point => {
    const decoration = Decoration.Point.widget(widget.of(value), { side: 1, trackMode: undefined })
    valueByDecoration.set(decoration, value)
    return decoration
  }

  // Wordgard renders adjacent wrappers with equal attributes as one element.
  // Adjacent units alternate between two attributes to stay apart.
  const viewDecorations = ['0', '1'].map((slot) => {
    return Decoration.Range.wrapper('span', {
      attributes: { class: spec.viewClass, 'data-slot': slot },
      rank: VIEW_RANK,
      scope: 'all',
    })
  })
  const leadDecoration = Decoration.Range.wrapper('span', {
    attributes: { class: ATOM_VIEW_LEAD_CLASS },
    rank: CONTENT_RANK,
    scope: 'all',
  })
  const contentDecoration = Decoration.Range.wrapper('span', {
    attributes: { class: spec.contentClass, ...spec.contentAttributes },
    rank: CONTENT_RANK,
    scope: 'all',
  })

  // Replace the decorations in `ranges`. `value` is already mapped to the
  // document of `state`.
  const rebuild = (
    value: AtomViewState,
    state: GardState,
    ranges: readonly PositionRange[],
  ): AtomViewState => {
    const previews: Array<[Decoration.Point, number]> = []
    const wrappers: Array<[Decoration.Range, number, number]> = []
    const updated: PreviewValue[] = []

    for (const range of ranges) {
      const previous = new Map<number, Decoration.Point>()
      const cursor = value.previews.cursor(range.from)
      while (cursor.value && cursor.from <= range.to) {
        previous.set(cursor.from, cursor.value)
        cursor.next()
      }

      forEachTextblock(state, range, (chunks, start) => {
        let slot = 0
        let previousEnd = -1
        for (const unit of getAtomUnits(chunks, spec.name)) {
          const from = unit.from + start
          const to = unit.to + start
          const pos = from + PREVIEW_OFFSET

          slot = from === previousEnd ? 1 - slot : 0
          previousEnd = to
          wrappers.push(
            [viewDecorations[slot], from, to],
            [leadDecoration, from, pos],
            [contentDecoration, pos, to],
          )

          const { mark } = unit
          const decoration = previous.get(pos)
          const old = decoration && valueByDecoration.get(decoration)
          if (decoration && old?.mark.eq(mark)) {
            previews.push([decoration, pos])
          } else if (old && spec.canUpdate?.(old.mark.attrs as Attrs, mark.attrs as Attrs)) {
            const next = { key: old.key, mark }
            updated.push(next)
            previews.push([createPreviewDecoration(next), pos])
          } else {
            previews.push([createPreviewDecoration({ key: {}, mark }), pos])
          }
        }
      })
    }

    return {
      previews: value.previews.modify({ replace: ranges, add: previews }),
      wrappers: value.wrappers.modify({ replace: ranges, add: wrappers }),
      updated,
    }
  }

  const getDocRange = (state: GardState): PositionRange => {
    return { from: 0, to: state.doc.contentLength }
  }

  const field: GardState.Field<AtomViewState> = GardState.Field.define({
    name: `meowdown-atom-view-${spec.name}`,
    create: (state) => {
      const empty = {
        previews: Decoration.Point.none,
        wrappers: Decoration.Range.none,
        updated: [],
      }
      return rebuild(empty, state, [getDocRange(state)])
    },
    update: (value, transaction) => {
      const { state, startState, docChanged, changes } = transaction
      // A configuration change or an effect can parse unchanged text again.
      const isRestyled =
        transaction.effects.length > 0 || getEditorConfig(state) !== getEditorConfig(startState)
      if (!docChanged && !isRestyled) return value
      const mapped = docChanged
        ? {
            previews: value.previews.map(changes),
            wrappers: value.wrappers.map(changes),
            updated: [],
          }
        : value
      if (!isRestyled) return rebuild(mapped, state, getChangedTextblockRanges(transaction))
      if (docChanged) return rebuild(mapped, state, [getDocRange(state)])
      const ranges = getRestyledTextblockRanges(transaction)
      return ranges.length > 0 || value.updated.length > 0 ? rebuild(value, state, ranges) : value
    },
    provide: (self) => [
      Decoration.Point.source.of((state) => state.field(self).previews),
      Decoration.Range.source.of((state) => state.field(self).wrappers),
    ],
  })

  const updatePlugin = Wordgard.Plugin.define(() => ({
    update: ({ editor, transactions }) => {
      const mounted = mountedByView.get(editor)
      if (!mounted) return
      for (const transaction of transactions) {
        for (const { key, mark } of transaction.state.field(field, false)?.updated ?? []) {
          const entry = mounted.get(key)
          if (!entry || entry.mark === mark) continue
          entry.mark = mark
          runGuarded(() => entry.preview.update?.(mark.attrs as Attrs))
        }
      }
    },
  }))

  return [field, updatePlugin.extension]
}

function runGuarded(callback: () => void): void {
  try {
    callback()
  } catch (error) {
    reportError(error)
  }
}
