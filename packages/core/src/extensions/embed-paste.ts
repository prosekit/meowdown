import { matchEmbed } from '@meowdown/markdown'
import { Node } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { history } from 'wordgard/history'
import type { GardState } from 'wordgard/state'

import { textToInlineLeaves } from '../schema/index.ts'

import { getPastedText } from './paste.ts'

export function detectEmbedUrl(text: string): string | undefined {
  const trimmed = text.trim()
  if (!trimmed || /\s/.test(trimmed)) return undefined
  return matchEmbed(trimmed) ? trimmed : undefined
}

function insertEmbedFromPaste(wg: Wordgard, url: string): void {
  const { from, to } = wg.state.selection
  wg.dispatch({
    changes: { from, to, insert: textToInlineLeaves(url) },
    annotations: history.isolate.of(true),
    scrollIntoView: true,
  })
  wg.dispatch({
    changes: { from, to: from + url.length, insert: textToInlineLeaves(`![](${url})`) },
    annotations: history.isolate.of(true),
    scrollIntoView: true,
  })
}

export function defineEmbedPaste(enabled?: (state: GardState) => boolean): GardState.Extension {
  return Wordgard.pasteHandler.of((wg, event, slice, _html, plainText) => {
    if (enabled && !enabled(wg.state)) return false
    const parent = wg.state.doc.resolve(wg.state.selection.from).parent
    if (!parent.node.isTextblock || parent.type.hasRole(Node.Role.Code)) return false
    const text = plainText || getPastedText(event, slice)
    if (!text) return false
    const url = detectEmbedUrl(text)
    if (!url) return false
    insertEmbedFromPaste(wg, url)
    return true
  })
}
