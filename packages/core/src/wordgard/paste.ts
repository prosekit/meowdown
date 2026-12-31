import { getAutolinkHref, matchEmbed } from '@meowdown/markdown'
import { insertText } from 'wordgard/command'
import { Leaf } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { history } from 'wordgard/history'
import type { GardState } from 'wordgard/state'
import { CodeBlock } from 'wordgard/types'

import { insertLink } from './links.ts'

export interface PasteOptions {
  linkPaste?: boolean | undefined
  embedPaste?: boolean | undefined
}

export function detectLinkUrl(text: string) {
  const trimmed = text.trim()
  if (!trimmed || /\s/.test(trimmed)) return
  return getAutolinkHref(trimmed)
}

export function detectEmbedUrl(text: string) {
  const trimmed = text.trim()
  if (!trimmed || /\s/.test(trimmed)) return
  return matchEmbed(trimmed) ? trimmed : undefined
}

function pasteEmbed(editor: Wordgard, url: string) {
  const { state } = editor
  const { from, to } = state.selection
  const raw = insertText(editor, { from, to, insert: url, userEvent: 'input.paste' })
  if (!raw) return false
  const transaction = state.update({ ...raw, annotations: history.isolate.of(true) })
  const start = transaction.changes.findInserted(
    (token) => token.is(Leaf.Text) && token.param === url,
  )
  if (start == null) return false
  editor.dispatch(transaction)
  const embed = insertText(editor, {
    from: start,
    to: start + url.length,
    insert: '![](' + url + ')',
    userEvent: 'input.paste.embed',
  })
  if (embed) editor.dispatch({ ...embed, annotations: history.isolate.of(true) })
  return true
}

export function definePaste(options: PasteOptions = {}): GardState.Extension {
  if (!options.linkPaste && !options.embedPaste) return []
  return Wordgard.pasteHandler.of((editor, event, slice, _html, text) => {
    const { state } = editor
    if (state.readOnly) return false
    const source = text || event.clipboardData?.getData('text/plain') || slice.textContent()
    if (options.linkPaste && !state.selection.empty) {
      const href = detectLinkUrl(source)
      if (href) {
        const spec = insertLink(editor, { href, wrapText: false })
        if (spec) {
          editor.dispatch({
            ...spec,
            annotations: history.isolate.of(true),
            userEvent: 'input.paste.link',
          })
          return true
        }
      }
    }
    if (!options.embedPaste) return false
    const block = state.sel.from.textblockParent
    if (block?.type === CodeBlock.type) return false
    const url = detectEmbedUrl(source)
    return !!url && pasteEmbed(editor, url)
  })
}
