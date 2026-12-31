import type { Wordgard } from 'wordgard/editor'

import { textToLeaves } from '../extensions/builders.ts'

import { findText } from './find-text.ts'

export function replaceText(view: Wordgard, query: string, replacement: string) {
  const from = findText(view.state.doc, query)
  if (from < 0) throw new Error(`Text "${query}" not found`)
  const to = from + query.length
  view.dispatch({ changes: { from, to, insert: textToLeaves(replacement) } })
}
