import { getAutolinkHref } from '@meowdown/markdown'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { Priority, withPriority } from '../editor.ts'
import { executeCommand } from '../utils/execute-command.ts'

import { insertLink } from './link-commands.ts'
import { getPastedText } from './paste.ts'

/**
 * The pasted text as a link `href` when the clipboard holds exactly one URL:
 * a `scheme:` URI, a `www.`/bare-domain URL (implied `https://`), or an email
 * (implied `mailto:`) — the same shapes autolinking recognizes.
 */
export function detectLinkUrl(text: string): string | undefined {
  const trimmed = text.trim()
  if (!trimmed || /\s/.test(trimmed)) return undefined
  return getAutolinkHref(trimmed)
}

export function defineLinkPaste(enabled?: (state: GardState) => boolean): GardState.Extension {
  return withPriority(
    Wordgard.pasteHandler.of((wg, event, slice, _html, plainText) => {
      if (enabled && !enabled(wg.state)) return false
      const text = plainText || getPastedText(event, slice)
      if (!text) return false
      const href = detectLinkUrl(text)
      if (!href) return false
      return executeCommand(
        wg,
        insertLink({
          href,
          wrapText: false,
        }),
      )
    }),
    Priority.high,
  )
}
