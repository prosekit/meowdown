import type { Attrs } from '@prosekit/pm/model'
import type { Selection } from '@prosekit/pm/state'
import { unwrapListSlice } from 'prosemirror-flat-list'

import type { MarkMode } from '../mark-mode.ts'

import { ClipboardSerializer } from './clipboard-serializer.ts'
import { serializePlainText } from './plain-text.ts'

export function serializeClipboardSelection(selection: Selection, mode: MarkMode) {
  const slice = unwrapListSlice(selection.content())
  const text =
    serializePlainText(slice, selection, mode) ||
    slice.content.textBetween(0, slice.content.size, '\n\n')
  const serializer = new ClipboardSerializer(selection.$from.doc.type.schema)
  const context: (string | Attrs | null)[] = []
  let { content, openStart, openEnd } = slice
  while (
    openStart > 1 &&
    openEnd > 1 &&
    content.childCount === 1 &&
    content.firstChild?.childCount === 1
  ) {
    const node = content.firstChild
    context.push(
      node.type.name,
      !node.type.hasRequiredAttrs() && node.attrs === node.type.create().attrs ? null : node.attrs,
    )
    content = node.content
    openStart--
    openEnd--
  }
  const wrap = document.createElement('div')
  wrap.append(serializer.serializeFragment(content))
  const tag = wrap.firstElementChild?.tagName
  const wrappers =
    tag === 'TR' ? ['tbody', 'table'] : tag === 'TD' || tag === 'TH' ? ['tr', 'tbody', 'table'] : []
  for (const tagName of wrappers) {
    const parent = document.createElement(tagName)
    parent.append(...wrap.childNodes)
    wrap.append(parent)
  }
  const depth = wrappers.length > 0 ? ' -' + wrappers.length : ''
  wrap.firstElementChild?.setAttribute(
    'data-pm-slice',
    `${openStart} ${openEnd}${depth} ${JSON.stringify(context)}`,
  )
  return { text, html: wrap.innerHTML }
}
