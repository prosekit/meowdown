import type { Mark, Plot } from 'wordgard/doc'

import {
  ATOM_MARK_NAMES,
  isMarkOfTypes,
  SYNTAX_MARK_NAMES,
  type MarkName,
} from '../extensions/mark-names.ts'
import {
  isTextLeaf,
  MdPack,
  type MdFileAttrs,
  type MdImageAttrs,
  type MdMathAttrs,
  type MdWikilinkAttrs,
} from '../schema/index.ts'

function getAtomDisplayText(atom: Mark): string {
  switch (atom.type.name as MarkName) {
    case 'mdWikilink': {
      const attrs = atom.value as MdWikilinkAttrs
      return attrs.display || attrs.target
    }
    case 'mdImage':
      return (atom.value as MdImageAttrs).alt
    case 'mdFile':
      return (atom.value as MdFileAttrs).name
    case 'mdMath':
      return (atom.value as MdMathAttrs).formula
    default:
      return ''
  }
}

/**
 * The textblock as its live-preview marks display it: syntax runs are
 * omitted and each atom unit is replaced by its display text.
 */
export function getTextblockDisplayText(textblock: Plot): string {
  let output = ''
  let previousPack: Mark | null = null
  let previousAtom: Mark | undefined

  for (const child of textblock.content) {
    if (!isTextLeaf(child) || !child.param) {
      previousPack = null
      previousAtom = undefined
      continue
    }
    const atom = child.marks.find((mark) => isMarkOfTypes(mark, ATOM_MARK_NAMES))
    const pack = MdPack.isInSet(child.marks)
    if (atom != null) {
      const continuesUnit =
        previousAtom != null && pack != null && previousPack != null && pack.eq(previousPack)
      previousPack = pack
      previousAtom = atom
      if (!continuesUnit) {
        output += getAtomDisplayText(atom)
      }
      continue
    }
    previousPack = null
    previousAtom = undefined
    if (!child.marks.some((mark) => isMarkOfTypes(mark, SYNTAX_MARK_NAMES))) {
      output += child.param
    }
  }
  return output
}
