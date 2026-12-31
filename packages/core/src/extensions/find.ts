import { Decoration, Wordgard } from 'wordgard/editor'
import { GardState, Transaction } from 'wordgard/state'

import { SHOW_CLASS } from '../class-names.ts'
import type { EditorCommand } from '../editor/command.ts'
import { guardFieldUpdate } from '../utils/guard-extension.ts'
import type { PositionRange } from '../utils/range.ts'

import { textToLeaves } from './builders.ts'
import { SearchQuery, type SearchMatch, type SearchQueryOptions } from './find-query.ts'

export type { SearchQueryOptions } from './find-query.ts'

const SEARCH_MATCH_CLASS = 'ProseMirror-search-match'
const ACTIVE_SEARCH_MATCH_CLASS = 'ProseMirror-active-search-match'

/**
 * The match count for the current search query, and the position of the match
 * that the selection sits on.
 */
export interface SearchStatus {
  /**
   * The total number of matches for the current search query.
   */
  total: number

  /**
   * The one-based position of the match that the selection sits on, or 0 when
   * the selection is not on a match.
   */
  active: number
}

/**
 * A function that receives the current search status.
 */
export type SearchStatusHandler = (status: SearchStatus) => void

interface SearchState {
  readonly query: SearchQuery
  readonly matches: readonly SearchMatch[]
  readonly activeIndex: number
  readonly decorations: Decoration.Range.Set
}

// The highest rank keeps the match inside every mark wrapper, so the CSS of an
// atom unit can look for a match in its source.
const matchDecoration = /* @__PURE__ */ Decoration.Range.wrapper('span', {
  attributes: { class: SEARCH_MATCH_CLASS },
  rank: 100,
})

// Hide and focus mode render syntax runs, link destinations, and link titles at
// font-size 0, so a match landing in one would paint an invisible box. Reveal
// the active match through the same `show` class focus mode uses. Only the
// active one: a query matching twenty destinations must not reflow the page.
const activeMatchDecoration = /* @__PURE__ */ Decoration.Range.wrapper('span', {
  attributes: { class: `${ACTIVE_SEARCH_MATCH_CLASS} ${SHOW_CLASS}` },
  rank: 100,
})

const setQueryEffect = /* @__PURE__ */ Transaction.Effect.define<SearchQuery>({
  name: 'meowdown-search-query',
})

function findMatchIndex(matches: readonly SearchMatch[], { from, to }: PositionRange): number {
  return matches.findIndex((match) => match.from === from && match.to === to)
}

function createDecorations(
  matches: readonly SearchMatch[],
  activeIndex: number,
): Decoration.Range.Set {
  return Decoration.Range.set((add) => {
    for (const [i, { from, to }] of matches.entries()) {
      if (from === to) continue
      add(i === activeIndex ? activeMatchDecoration : matchDecoration, from, to)
    }
  })
}

function createSearchState(
  query: SearchQuery,
  matches: readonly SearchMatch[],
  selection: PositionRange,
): SearchState {
  const activeIndex = findMatchIndex(matches, selection)
  return { query, matches, activeIndex, decorations: createDecorations(matches, activeIndex) }
}

function updateSearchState(search: SearchState, transaction: Transaction): SearchState {
  let query = search.query
  for (const effect of transaction.effects) {
    if (effect.is(setQueryEffect)) query = effect.value
  }
  const { newDoc, newSelection } = transaction
  if (query !== search.query || (transaction.docChanged && query.valid)) {
    return createSearchState(query, query.findAll(newDoc), newSelection)
  }
  if (findMatchIndex(search.matches, newSelection) === search.activeIndex) return search
  return createSearchState(query, search.matches, newSelection)
}

const searchField: GardState.Field<SearchState> = /* @__PURE__ */ GardState.Field.define({
  name: 'meowdown-search',
  create: (state) => createSearchState(new SearchQuery({ search: '' }), [], state.selection),
  update: guardFieldUpdate('find the search matches', updateSearchState, ({ query }) => {
    return { query, matches: [], activeIndex: -1, decorations: Decoration.Range.none }
  }),
  provide: (field) => Decoration.Range.source.of((state) => state.field(field).decorations),
})

/**
 * Returns the current search status.
 */
export function getSearchStatus(state: GardState): SearchStatus {
  const search = state.field(searchField, false)
  if (!search) return { total: 0, active: 0 }
  return { total: search.matches.length, active: search.activeIndex + 1 }
}

/**
 * Registers a handler that is called whenever the search status changes. It
 * can be used to render a match counter.
 */
export function defineSearchStatusHandler(handler: SearchStatusHandler): GardState.Extension {
  return Wordgard.transactionListener.of((transactions, view) => {
    const status = getSearchStatus(view.state)
    const previous = getSearchStatus(transactions[0].startState)
    if (status.total === previous.total && status.active === previous.active) return
    handler(status)
  })
}

function findNextMatch(
  matches: readonly SearchMatch[],
  { from, to }: PositionRange,
  wrap: boolean,
): SearchMatch | undefined {
  const next = matches.find((match) => match.from >= to)
  if (next || !wrap) return next
  return matches.find((match) => match.to <= from)
}

function findPreviousMatch(
  matches: readonly SearchMatch[],
  { from, to }: PositionRange,
  wrap: boolean,
): SearchMatch | undefined {
  const previous = matches.findLast((match) => match.to <= from)
  if (previous || !wrap) return previous
  return matches.findLast((match) => match.from >= to)
}

function scrollActiveIntoView(view: Wordgard): void {
  if (!view.connected) return
  view.contentDOM.querySelector(`.${ACTIVE_SEARCH_MATCH_CLASS}`)?.scrollIntoView({
    block: 'nearest',
    inline: 'nearest',
    behavior: 'smooth',
  })
}

function withScrollActiveIntoView(command: EditorCommand): EditorCommand {
  return (state, dispatch, view) => {
    const applied = command(state, dispatch, view)
    if (applied && dispatch && view) {
      // Wait for the view to draw the new active match.
      setTimeout(() => scrollActiveIntoView(view), 50)
    }
    return applied
  }
}

/**
 * Returns a command that updates the search query and selects the first match
 * at or after the selection start, wrapping around to the first match in the
 * document. When the query matches nothing, a selection left by a previous
 * query collapses to its start. An empty query clears the highlights and
 * leaves the selection alone. The command is a no-op when the query is
 * unchanged, so it can be dispatched on every input change.
 */
function setSearchQuery(options: SearchQueryOptions): EditorCommand {
  return withScrollActiveIntoView((state, dispatch) => {
    const search = state.field(searchField, false)
    const query = new SearchQuery(options)
    if (!search || search.query.eq(query)) return false
    if (!dispatch) return true
    const { from } = state.selection
    const matches = query.findAll(state.doc)
    const match = matches.find((item) => item.from >= from) ?? matches.at(0)
    const effects = setQueryEffect.of(query)
    if (match) {
      dispatch({
        effects,
        selection: { anchor: match.from, head: match.to },
        scrollIntoView: true,
      })
    } else if (query.valid && search.activeIndex >= 0) {
      dispatch({ effects, selection: { anchor: from } })
    } else {
      dispatch({ effects })
    }
    return true
  })
}

function createFindCommand(direction: 'next' | 'previous', wrap: boolean): EditorCommand {
  return withScrollActiveIntoView((state, dispatch) => {
    const search = state.field(searchField, false)
    if (!search) return false
    const findMatch = direction === 'next' ? findNextMatch : findPreviousMatch
    const match = findMatch(search.matches, state.selection, wrap)
    if (!match) return false
    dispatch?.({ selection: { anchor: match.from, head: match.to }, scrollIntoView: true })
    return true
  })
}

function createReplaceCommand(wrap: boolean, moveForward: boolean): EditorCommand {
  return withScrollActiveIntoView((state, dispatch) => {
    const search = state.field(searchField, false)
    if (!search) return false
    const { query, matches, activeIndex } = search
    if (activeIndex < 0) {
      const { from } = state.selection
      const next = findNextMatch(matches, { from, to: from }, wrap)
      if (!next || !moveForward) return false
      dispatch?.({ selection: { anchor: next.from, head: next.to }, scrollIntoView: true })
      return true
    }
    const active = matches[activeIndex]
    const replacement = query.getReplacement(active)
    const shift = replacement.length - (active.to - active.from)
    const next = moveForward ? findNextMatch(matches, active, wrap) : undefined
    const offset = next && next.from >= active.to ? shift : 0
    dispatch?.({
      changes: { from: active.from, to: active.to, insert: textToLeaves(replacement) },
      selection: next
        ? { anchor: next.from + offset, head: next.to + offset }
        : { anchor: active.from, head: active.to + shift },
      scrollIntoView: true,
    })
    return true
  })
}

function replaceAll(): EditorCommand {
  return withScrollActiveIntoView((state, dispatch) => {
    const search = state.field(searchField, false)
    if (!search) return false
    dispatch?.({
      changes: search.matches.map((match) => ({
        from: match.from,
        to: match.to,
        insert: textToLeaves(search.query.getReplacement(match)),
      })),
    })
    return true
  })
}

export const findCommands = {
  setSearchQuery,
  findNext: () => createFindCommand('next', true),
  findPrev: () => createFindCommand('previous', true),
  findNextNoWrap: () => createFindCommand('next', false),
  findPrevNoWrap: () => createFindCommand('previous', false),
  replaceNext: () => createReplaceCommand(true, true),
  replaceNextNoWrap: () => createReplaceCommand(false, true),
  replaceCurrent: () => createReplaceCommand(false, false),
  replaceAll,
}

/**
 * Find over the editor's text. `setSearchQuery` highlights every match and
 * selects the first one at or after the caret; `findNext` and `findPrev` walk
 * the matches and wrap at the document edges. A match sitting in a run the
 * current mark mode hides reveals itself while it is the active one.
 */
export function defineFind(): GardState.Extension {
  return searchField
}
