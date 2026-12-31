import type { Command } from 'wordgard/command'
import type { Plot } from 'wordgard/doc'
import { Decoration, Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, Transaction } from 'wordgard/state'

import { SHOW_CLASS } from '../class-names.ts'
import { union } from '../editor.ts'
import { getPlotText } from '../schema/index.ts'
import { guardDecorations } from '../utils/guard-plugin.ts'
import type { PositionRange } from '../utils/range.ts'

export interface SearchQueryOptions {
  search: string
  caseSensitive?: boolean | undefined
  literal?: boolean | undefined
  regexp?: boolean | undefined
  wholeWord?: boolean | undefined
}

export interface SearchStatus {
  total: number
  active: number
}

export type SearchStatusHandler = (status: SearchStatus) => void

interface SearchState {
  readonly query: SearchQueryOptions | null
  readonly matches: readonly PositionRange[]
  readonly activeIndex: number
}

const EMPTY_SEARCH_STATE: SearchState = {
  query: null,
  matches: [],
  activeIndex: -1,
}

export const setSearchQueryEffect = Transaction.Effect.define<SearchQueryOptions | null>({
  name: 'meowdown-set-search-query',
})

const setActiveMatchEffect = Transaction.Effect.define<number>({
  name: 'meowdown-set-active-match',
})

function escapeRegExp(str: string): string {
  return str.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
}

function compileSearchRegex(query: SearchQueryOptions): RegExp | null {
  if (!query.search) return null
  let pattern = query.regexp && !query.literal ? query.search : escapeRegExp(query.search)
  if (query.wholeWord) {
    pattern = `\\b(?:${pattern})\\b`
  }
  const flags = query.caseSensitive ? 'g' : 'gi'
  try {
    return new RegExp(pattern, flags)
  } catch {
    return null
  }
}

function findMatchesInDoc(doc: Plot.Doc, query: SearchQueryOptions | null): PositionRange[] {
  if (!query || !query.search) return []
  const regex = compileSearchRegex(query)
  if (!regex) return []

  const matches: PositionRange[] = []
  doc.iterate(0, doc.length, (node, pos) => {
    if (!node.isPlot || !node.isTextblock) return
    const text = getPlotText(node)
    if (!text) return false
    const blockStart = pos + 1
    regex.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = regex.exec(text)) !== null) {
      if (match[0].length === 0) {
        regex.lastIndex++
        continue
      }
      matches.push({
        from: blockStart + match.index,
        to: blockStart + match.index + match[0].length,
      })
    }
    return false
  })
  return matches
}

function findActiveIndexForSelection(
  matches: readonly PositionRange[],
  from: number,
  to: number,
): number {
  if (matches.length === 0) return -1
  const exact = matches.findIndex((m) => m.from === from && m.to === to)
  if (exact >= 0) return exact
  const atOrAfter = matches.findIndex((m) => m.from >= from)
  return atOrAfter >= 0 ? atOrAfter : 0
}

const searchStateField = GardState.Field.define<SearchState>({
  name: 'meowdown-search-state',
  create: () => EMPTY_SEARCH_STATE,
  update(value, tr) {
    let query = value.query
    let queryChanged = false
    let explicitActive: number | undefined

    for (const effect of tr.effects) {
      if (effect.is(setSearchQueryEffect)) {
        query = effect.value
        queryChanged = true
      } else if (effect.is(setActiveMatchEffect)) {
        explicitActive = effect.value
      }
    }

    if (queryChanged) {
      if (!query || !query.search) return EMPTY_SEARCH_STATE
      const matches = findMatchesInDoc(tr.newDoc, query)
      const sel = tr.newSelection
      const activeIndex =
        explicitActive != null
          ? explicitActive
          : findActiveIndexForSelection(matches, sel.from, sel.to)
      return { query, matches, activeIndex }
    }

    if (!value.query) return value

    if (tr.docChanged) {
      const matches = findMatchesInDoc(tr.newDoc, value.query)
      const sel = tr.newSelection
      const activeIndex =
        explicitActive != null
          ? explicitActive
          : findActiveIndexForSelection(matches, sel.from, sel.to)
      return { query: value.query, matches, activeIndex }
    }

    if (explicitActive != null) {
      return { ...value, activeIndex: explicitActive }
    }

    if (tr.selection != null && value.matches.length > 0) {
      const exact = value.matches.findIndex(
        (m) => m.from === tr.newSelection.from && m.to === tr.newSelection.to,
      )
      if (exact >= 0 && exact !== value.activeIndex) {
        return { ...value, activeIndex: exact }
      }
    }

    return value
  },
})

export function getSearchStatus(state: GardState): SearchStatus {
  const searchState = state.field(searchStateField, false)
  if (!searchState || searchState.matches.length === 0) {
    return { total: 0, active: 0 }
  }
  return {
    total: searchState.matches.length,
    active: searchState.activeIndex >= 0 ? searchState.activeIndex + 1 : 0,
  }
}

export function setSearchQuery(queryOrString: SearchQueryOptions | string | null): Command {
  return (wg: Wordgard) => {
    const query: SearchQueryOptions | null =
      typeof queryOrString === 'string'
        ? queryOrString
          ? { search: queryOrString }
          : null
        : queryOrString && queryOrString.search
          ? queryOrString
          : null

    const matches = findMatchesInDoc(wg.state.doc, query)
    const activeIndex = findActiveIndexForSelection(
      matches,
      wg.state.selection.from,
      wg.state.selection.to,
    )
    const activeMatch = activeIndex >= 0 ? matches[activeIndex] : undefined

    wg.dispatch({
      effects: [setSearchQueryEffect.of(query), setActiveMatchEffect.of(activeIndex)],
      selection: activeMatch ? GardSelection.range(activeMatch.from, activeMatch.to) : undefined,
      scrollIntoView: activeMatch != null,
    })
    return true
  }
}

function stepMatch(delta: 1 | -1): Command {
  return (wg: Wordgard) => {
    const searchState = wg.state.field(searchStateField, false)
    if (!searchState || searchState.matches.length === 0) return false
    const total = searchState.matches.length
    const current = searchState.activeIndex
    const nextIndex = current < 0 ? (delta > 0 ? 0 : total - 1) : (current + delta + total) % total
    const match = searchState.matches[nextIndex]
    wg.dispatch({
      effects: setActiveMatchEffect.of(nextIndex),
      selection: GardSelection.range(match.from, match.to),
      scrollIntoView: true,
    })
    return true
  }
}

export function findNext(): Command {
  return stepMatch(1)
}

export function findPrev(): Command {
  return stepMatch(-1)
}

export const findPrevious = findPrev

export function defineSearchStatusHandler(handler: SearchStatusHandler): GardState.Extension {
  return Wordgard.updateListener.of((update) => {
    const prev = getSearchStatus(update.startState)
    const next = getSearchStatus(update.state)
    if (prev.total !== next.total || prev.active !== next.active) {
      handler(next)
    }
  })
}

const matchDeco = Decoration.Range.wrapper('span', {
  attributes: { class: 'meowdown-search-match' },
})

const activeMatchDeco = Decoration.Range.wrapper('span', {
  attributes: { class: `meowdown-search-match meowdown-search-match-active ${SHOW_CLASS}` },
})

function buildSearchDecorations(state: GardState): Decoration.Range.Set {
  const searchState = state.field(searchStateField, false)
  if (!searchState || searchState.matches.length === 0) return Decoration.Range.none
  return Decoration.Range.set((add) => {
    for (let i = 0; i < searchState.matches.length; i++) {
      const match = searchState.matches[i]
      if (match.from >= match.to) continue
      add(i === searchState.activeIndex ? activeMatchDeco : matchDeco, match.from, match.to)
    }
  })
}

/**
 * Find over the editor's text. `setSearchQuery` highlights every match and
 * selects the first one at or after the caret; `findNext` and `findPrev` walk
 * the matches and wrap at the document edges.
 */
export function defineFind(): GardState.Extension {
  return union(
    searchStateField,
    Decoration.Range.source.of(guardDecorations(buildSearchDecorations, Decoration.Range.none)),
  )
}
