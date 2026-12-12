import { definePlugin, type PlainExtension } from '@prosekit/core'
import type { Slice } from '@prosekit/pm/model'
import { Plugin, PluginKey } from '@prosekit/pm/state'

import { getMarkMode } from '../mark-mode-config.ts'

import { getClipboardSerializer, serializePlainText, transformCopiedSlice } from './copy.ts'
import {
  createClipboardParser,
  defaultTextSlice,
  foreignHTMLToMarkdown,
  isMeowdownClipboardHTML,
  markdownToSlice,
} from './paste.ts'

const clipboardKey = new PluginKey('meowdown-clipboard')

/**
 * The clipboard pipeline: semantic HTML with `data-md` / `data-meowdown` plus
 * markdown `text/plain` on copy; `data-md` parsing, foreign-HTML markdown
 * conversion, and blank-line-aware plain text parsing on paste.
 */
export function defineClipboard(): PlainExtension {
  return definePlugin(({ schema }) => {
    let pendingSlice: Slice | undefined
    return new Plugin({
      key: clipboardKey,
      props: {
        transformCopied: (slice, view) => transformCopiedSlice(view.state.schema, slice),
        clipboardSerializer: getClipboardSerializer(schema),
        clipboardTextSerializer: (slice, view) => {
          return serializePlainText(view.state.schema, slice, getMarkMode(view.state))
        },
        clipboardParser: createClipboardParser(schema),
        transformPastedHTML: (html, view) => {
          if (isMeowdownClipboardHTML(html)) return html
          const parent = view.state.selection.$from.parent
          if (!parent.inlineContent || parent.type.spec.code) return html
          const markdown = foreignHTMLToMarkdown(html)
          if (!markdown.trim()) return html
          pendingSlice = markdownToSlice(view.state.schema, markdown)
          return ''
        },
        clipboardTextParser: (text, $context, plain, view) => {
          const { schema: stateSchema } = view.state
          if (plain) return defaultTextSlice(stateSchema, text, $context)
          return (pendingSlice = markdownToSlice(stateSchema, text))
        },
        transformPasted: (slice) => {
          if (pendingSlice == null) return slice
          const result = pendingSlice
          pendingSlice = undefined
          return result
        },
      },
    })
  })
}
