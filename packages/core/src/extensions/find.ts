import {
  defineCommands,
  definePlugin,
  defineUpdateHandler,
  union,
  type PlainExtension,
} from '@prosekit/core'
import {
  defineSearchCommands,
  defineSearchQuery,
  getSearchStatus,
  type SearchStatus,
  type SearchStatusHandler,
} from '@prosekit/extensions/search'
import { Plugin, type Command, type EditorState } from '@prosekit/pm/state'
import { Decoration, DecorationSet } from '@prosekit/pm/view'
import { getSearchState, setSearchState } from 'prosemirror-search'

import { SHOW_CLASS } from '../class-names.ts'
import { guardAppendTransaction, guardDecorations } from '../utils/guard-plugin.ts'

const FIND_RESUME_MS = 150

// prosemirror-search scans its whole search range again on each document
// change. This range holds no text, so it pauses the scan and keeps the query.
const PAUSED_RANGE = { from: 0, to: 1 }

function isFindPaused(state: EditorState): boolean {
  return getSearchState(state)?.range != null
}

const resumeFind: Command = (state, dispatch) => {
  const search = getSearchState(state)
  if (search?.range == null) return false
  dispatch?.(setSearchState(state.tr, search.query))
  return true
}

const pauseWhileTyping = new Plugin({
  appendTransaction: guardAppendTransaction((transactions, _oldState, newState) => {
    const search = getSearchState(newState)
    if (search == null || !search.query.valid || search.range != null) return
    if (!transactions.some((transaction) => transaction.docChanged)) return
    return setSearchState(newState.tr, search.query, PAUSED_RANGE)
  }),
  view: () => {
    let timer: ReturnType<typeof setTimeout> | undefined
    return {
      update: (view, prevState) => {
        if (!isFindPaused(view.state)) return
        if (isFindPaused(prevState) && view.state.doc.eq(prevState.doc)) return
        clearTimeout(timer)
        timer = setTimeout(() => {
          if (!view.isDestroyed) resumeFind(view.state, view.dispatch)
        }, FIND_RESUME_MS)
      },
      destroy: () => {
        clearTimeout(timer)
      },
    }
  },
})

// Hide and focus mode render syntax runs, link destinations, and link titles at
// font-size 0, so a match landing in one would paint an invisible box. Reveal
// the active match through the same `show` class focus mode uses. Only the
// active one: a query matching twenty destinations must not reflow the page.
const revealActiveMatch = new Plugin({
  props: {
    decorations: guardDecorations((state) => {
      const { from, to, empty } = state.selection
      if (empty || getSearchStatus(state).active === 0) return
      return DecorationSet.create(state.doc, [Decoration.inline(from, to, { class: SHOW_CLASS })])
    }),
  },
})

/**
 * Find over the editor's text. `setSearchQuery` highlights every match and
 * selects the first one at or after the caret; `findNext` and `findPrev` walk
 * the matches and wrap at the document edges. A match sitting in a run the
 * current mark mode hides reveals itself while it is the active one.
 *
 * A document change pauses the match highlights, and they come back
 * {@link FIND_RESUME_MS} after the last change. `resumeFind` brings them back
 * at once.
 */
export function defineFind() {
  return union(
    defineSearchQuery(),
    defineSearchCommands(),
    defineCommands({ resumeFind: () => resumeFind }),
    definePlugin(revealActiveMatch),
    definePlugin(pauseWhileTyping),
  )
}

/**
 * Registers a handler that is called whenever the search status changes. The
 * status keeps its last value while a document change pauses the match
 * highlights.
 */
export function defineFindStatusHandler(handler: SearchStatusHandler): PlainExtension {
  let reported: SearchStatus | undefined
  return defineUpdateHandler((view, prevState) => {
    if (isFindPaused(view.state)) return
    const status = getSearchStatus(view.state)
    const previous = reported ?? getSearchStatus(prevState)
    reported = status
    if (status.total === previous.total && status.active === previous.active) return
    handler(status)
  })
}
