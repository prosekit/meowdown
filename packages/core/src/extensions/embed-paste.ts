import { matchEmbed } from '@meowdown/markdown'
import { Slice } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { history } from 'wordgard/history'
import { GardSelection, type GardState } from 'wordgard/state'

import { textToLeaves } from './builders.ts'
import { getPastedText } from './paste.ts'
import { CodeBlock } from './schema.ts'

export function detectEmbedUrl(text: string): string | undefined {
  const trimmed = text.trim()
  if (!trimmed || /\s/.test(trimmed)) return undefined
  return matchEmbed(trimmed) ? trimmed : undefined
}

function insertEmbedFromPaste(view: Wordgard, url: string): void {
  const { from, to } = view.state.selection
  // Insert the raw URL as its own history event.
  view.dispatch({
    changes: { from, to, fit: Slice.of(textToLeaves(url)) },
    selection: GardSelection.cursor(from + url.length),
    annotations: history.isolate.of('before'),
    userEvent: 'input.paste',
  })
  // Rewrite it to `![](url)` in a separate history event, so one undo restores the link.
  const embed = `![](${url})`
  view.dispatch({
    changes: { from, to: from + url.length, insert: textToLeaves(embed) },
    selection: GardSelection.cursor(from + embed.length),
    annotations: history.isolate.of('before'),
    userEvent: 'input.paste',
  })
}

/**
 * Auto-embed a pasted tweet or YouTube link. When the clipboard holds exactly
 * one such URL, the link is rewritten to `![](url)`, which the image pipeline
 * renders as a rich embed. Enable it through the `embedPaste` configuration
 * or install this standalone extension.
 */
export function defineEmbedPaste(enabled?: (state: GardState) => boolean): GardState.Extension {
  return Wordgard.pasteHandler.of((view, event, slice) => {
    const { state } = view
    if (enabled && !enabled(state)) return false
    const textblock = state.sel.from.textblockParent
    if (!textblock || textblock.type === CodeBlock) return false
    const text = getPastedText(event, slice)
    if (!text) return false
    const url = detectEmbedUrl(text)
    if (!url) return false
    insertEmbedFromPaste(view, url)
    return true
  })
}
