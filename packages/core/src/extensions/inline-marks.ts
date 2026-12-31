import { GardState } from 'wordgard/state'

import {
  MEOWDOWN_MARK_ELEMENTS,
  type MdFileAttrs,
  type MdImageAttrs,
  type MdLinkTextAttrs,
  type MdMathAttrs,
  type MdPackAttrs,
  type MdWikilinkAttrs,
} from '../schema/marks.ts'

export type {
  MdFileAttrs,
  MdImageAttrs,
  MdLinkTextAttrs,
  MdMathAttrs,
  MdPackAttrs,
  MdWikilinkAttrs,
}

export function packAttrsEqual(a: MdPackAttrs, b: MdPackAttrs): boolean {
  if (a === b) return true
  if (a.key !== b.key) return false
  if ((a.slot ?? null) !== (b.slot ?? null)) return false
  if ((a.revealInFocus ?? null) !== (b.revealInFocus ?? null)) return false
  if ((a.revealInHide ?? null) !== (b.revealInHide ?? null)) return false
  const dataA = 'data' in a ? a.data : null
  const dataB = 'data' in b ? b.data : null
  if (dataA === dataB) return true
  if (!dataA || !dataB) return false
  if (dataA.href !== dataB.href) return false
  const titleA = 'title' in dataA ? dataA.title : ''
  const titleB = 'title' in dataB ? dataB.title : ''
  return titleA === titleB
}

export function defineInlineMarks(): GardState.Extension {
  return GardState.schemaElement.of(MEOWDOWN_MARK_ELEMENTS)
}
