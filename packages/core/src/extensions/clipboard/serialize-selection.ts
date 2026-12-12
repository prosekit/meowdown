import type { Attrs } from '@prosekit/pm/model'
import type { Selection } from '@prosekit/pm/state'
import { unwrapListSlice } from 'prosemirror-flat-list'

import type { MarkMode } from '../mark-mode.ts'

import { getClipboardSerializer } from './clipboard-serializer.ts'
import { serializePlainText } from './plain-text.ts'

export interface ClipboardData {
  /**
   * The `text/plain` flavor.
   */
  text: string
  /**
   * The `text/html` flavor.
   */
  html: string
}

/**
 * Serialize a selection to the clipboard flavors a `MarkdownEditor` copy
 * writes, without an `EditorView`. The selection's document must carry inline
 * marks.
 */
export function serializeClipboardSelection(selection: Selection, mode: MarkMode): ClipboardData {
  // Follows `serializeForClipboard`:
  // https://code.haverbeke.berlin/prosemirror/prosemirror-view/src/tag/1.44.3/src/clipboard.ts#L6-L41
  const slice = unwrapListSlice(selection.content())
  const text =
    serializePlainText(slice, selection, mode) ||
    slice.content.textBetween(0, slice.content.size, '\n\n')

  const context: Array<string | Attrs | null> = []
  let { content, openStart, openEnd } = slice
  while (
    openStart > 1 &&
    openEnd > 1 &&
    content.childCount === 1 &&
    content.child(0).childCount === 1
  ) {
    openStart--
    openEnd--
    const node = content.child(0)
    const isDefault = !node.type.hasRequiredAttrs() && node.attrs === node.type.create().attrs
    context.push(node.type.name, isDefault ? null : node.attrs)
    content = node.content
  }

  const serializer = getClipboardSerializer(selection.$from.doc.type.schema)
  const wrap = document.createElement('div')
  wrap.append(serializer.serializeFragment(content))

  // The schema's only elements that need a parent to survive `innerHTML`.
  const tagName = wrap.firstElementChild?.tagName
  const wrappers =
    tagName === 'TR'
      ? ['tbody', 'table']
      : tagName === 'TD' || tagName === 'TH'
        ? ['tr', 'tbody', 'table']
        : []
  for (const wrapper of wrappers) {
    const parent = document.createElement(wrapper)
    parent.append(...wrap.childNodes)
    wrap.append(parent)
  }

  const depth = wrappers.length > 0 ? ` -${wrappers.length}` : ''
  wrap.firstElementChild?.setAttribute(
    'data-pm-slice',
    `${openStart} ${openEnd}${depth} ${JSON.stringify(context)}`,
  )
  return { text, html: wrap.innerHTML }
}
