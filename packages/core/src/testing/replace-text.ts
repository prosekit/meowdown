import type { Wordgard } from 'wordgard/editor'

import { textToInlineLeaves } from '../schema/index.ts'

import { findText } from './find-text.ts'

export function replaceText(wg: Wordgard, query: string, replacement: string) {
  const from = findText(wg.state.doc, query)
  if (from < 0) throw new Error(`Text "${query}" not found`)
  const to = from + query.length
  wg.dispatch({
    changes: { from, to, insert: textToInlineLeaves(replacement) },
  })
}
