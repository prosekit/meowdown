import type { Command } from 'wordgard/command'
import { Leaf, type Plot } from 'wordgard/doc'
import { Decoration, Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, Transaction } from 'wordgard/state'

export interface SearchQueryOptions {
  search: string
  caseSensitive?: boolean
  wholeWord?: boolean
  literal?: boolean
  regexp?: boolean
  replace?: string
}

export interface SearchStatus {
  total: number
  active: number
}

export type SearchStatusHandler = (status: SearchStatus) => void

interface Match {
  from: number
  to: number
  replacement: string
}

interface Search {
  query: SearchQueryOptions
  matches: Match[]
}

const changeSearch = Transaction.Effect.define<Search>()
const emptySearch: Search = { query: { search: '', literal: true }, matches: [] }

function compileQuery(query: SearchQueryOptions) {
  if (!query.search) return
  let pattern = query.search
  if (!query.regexp) {
    if (!query.literal)
      pattern = pattern.replaceAll('\\n', '\n').replaceAll('\\r', '\r').replaceAll('\\t', '\t')
    pattern = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  if (query.wholeWord) pattern = '(?<![\\p{L}\\p{N}_])(?:' + pattern + ')(?![\\p{L}\\p{N}_])'
  try {
    return new RegExp(pattern, query.caseSensitive ? 'gu' : 'giu')
  } catch {
    return
  }
}

function collectMatches(doc: Plot.Doc, query: SearchQueryOptions): Search {
  const matches: Match[] = []
  const pattern = compileQuery(query)
  if (pattern)
    doc.iterate((node, pos) => {
      if (!node.isPlot || !node.isTextblock) return
      const text = node.textContent()
      for (const match of text.matchAll(pattern)) {
        if (!match[0]) continue
        const from = pos + 1 + match.index
        const replacement = query.replace ?? ''
        matches.push({
          from,
          to: from + match[0].length,
          replacement: query.regexp
            ? replacement.replaceAll(/\$(\d+|&|\$)/g, (token: string, group: string) => {
                return group === '$' ? '$' : (match[group === '&' ? 0 : Number(group)] ?? token)
              })
            : replacement,
        })
      }
      return false
    })
  return { query, matches }
}

const searchField = GardState.Field.define<Search>({
  create: () => emptySearch,
  update(search, transaction) {
    for (const effect of transaction.effects) if (effect.is(changeSearch)) return effect.value
    return transaction.docChanged && search.query.search
      ? collectMatches(transaction.newDoc, search.query)
      : search
  },
})

export function getSearchStatus(state: GardState): SearchStatus {
  const { matches } = state.field(searchField, false) ?? emptySearch
  const { from, to } = state.selection
  return {
    total: matches.length,
    active: matches.findIndex((match) => match.from === from && match.to === to) + 1,
  }
}

function selectMatch(match: Match): Transaction.Spec {
  return {
    selection: GardSelection.range(match.from, match.to),
    scrollIntoView: true,
    userEvent: 'select.search',
  }
}

export const setSearchQuery: Command.Pure<string | SearchQueryOptions> = ({ state }, input) => {
  const query = typeof input === 'string' ? { search: input, literal: true } : input
  const current = state.field(searchField).query
  if (
    current.search === query.search &&
    current.caseSensitive === query.caseSensitive &&
    current.regexp === query.regexp &&
    current.literal === query.literal &&
    current.wholeWord === query.wholeWord &&
    current.replace === query.replace
  )
    return false
  const search = collectMatches(state.doc, query)
  const match =
    search.matches.find((item) => item.from >= state.selection.from) ?? search.matches[0]
  const spec: Transaction.Spec = match ? selectMatch(match) : {}
  if (!match && compileQuery(query) && getSearchStatus(state).active)
    spec.selection = GardSelection.cursor(state.selection.from)
  return { ...spec, userEvent: 'select.search', effects: changeSearch.of(search) }
}

function navigate(forward: boolean, wrap: boolean): Command.Pure {
  return ({ state }) => {
    const { matches } = state.field(searchField)
    const match = forward
      ? (matches.find((item) => item.from >= state.selection.to) ?? (wrap ? matches[0] : undefined))
      : (matches.findLast((item) => item.to <= state.selection.from) ??
        (wrap ? matches.at(-1) : undefined))
    return match ? selectMatch(match) : false
  }
}

export const findNext = navigate(true, true)
export const findPrevious = navigate(false, true)
export const findNextNoWrap = navigate(true, false)
export const findPreviousNoWrap = navigate(false, false)

function replacementChange({ from, to, replacement }: Match) {
  return { from, to, insert: replacement ? [Leaf.text(replacement)] : [] }
}

export const replaceAll: Command.Pure = ({ state }) => {
  const { matches } = state.field(searchField)
  return state.readOnly || matches.length === 0
    ? false
    : { changes: matches.map(replacementChange) }
}

export const replaceCurrent: Command.Pure = ({ state }) => {
  const match = state.field(searchField).matches[getSearchStatus(state).active - 1]
  return state.readOnly || !match
    ? false
    : {
        changes: replacementChange(match),
        selection: GardSelection.range(match.from, match.from + match.replacement.length),
        userEvent: 'select.search',
      }
}

function replaceAndAdvance(wrap: boolean): Command.Pure {
  return ({ state }) => {
    if (state.readOnly) return false
    const spec = replaceCurrent({ state }, null)
    const next = (wrap ? findNext : findNextNoWrap)({ state }, null)
    if (!spec) return next
    if (!next || state.field(searchField).matches.length === 1) return spec
    const selection = next.selection
    if (!(selection instanceof GardSelection.Text)) return spec
    return {
      ...spec,
      selection: (_context, changes) => {
        return GardSelection.range(
          changes.mapPos(selection.from, 1),
          changes.mapPos(selection.to, -1),
        )
      },
      scrollIntoView: true,
    }
  }
}
export const replaceNext = replaceAndAdvance(true)
export const replaceNextNoWrap = replaceAndAdvance(false)

const highlight = Decoration.Range.wrapper('span', {
  rank: 0,
  attributes: { 'data-search-match': '' },
})
const activeHighlight = Decoration.Range.wrapper('span', {
  rank: 0,
  attributes: { 'data-search-match': 'active' },
})

export function defineSearchStatusHandler(handler: SearchStatusHandler) {
  return Wordgard.transactionListener.of((transactions, editor) => {
    if (transactions.length === 0) return
    const before = getSearchStatus(transactions[0].startState)
    const after = getSearchStatus(editor.state)
    if (before.active !== after.active || before.total !== after.total) handler(after)
  })
}

export function defineFind(
  options: { onSearchChange?: SearchStatusHandler | undefined } = {},
): GardState.Extension {
  return [
    searchField,
    options.onSearchChange ? defineSearchStatusHandler(options.onSearchChange) : [],
    Decoration.Range.source.of((state) => {
      const { matches } = state.field(searchField)
      if (matches.length === 0) return Decoration.Range.none
      const { from, to } = state.selection
      return Decoration.Range.set((add) => {
        for (const match of matches)
          add(
            match.from === from && match.to === to ? activeHighlight : highlight,
            match.from,
            match.to,
          )
      })
    }),
    Wordgard.theme({
      '[data-search-match]': { backgroundColor: 'var(--meowdown-search-match, #ffeb7880)' },
      '[data-search-match="active"]': { backgroundColor: 'var(--meowdown-search-active, #ffae42)' },
      '[data-search-match="active"] :is([data-md-source], [data-md-syntax], [data-md-math-source])':
        { display: 'inline' },
    }),
  ]
}
