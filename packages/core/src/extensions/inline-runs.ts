import type { Leaf, Mark, Plot } from 'wordgard/doc'

import { isTextLeaf, MdPack, type MdPackAttrs } from '../schema/index.ts'

import { packAttrsEqual } from './inline-marks.ts'
import { ATOM_MARK_NAMES, isMarkOfTypes, SYNTAX_MARK_NAMES } from './mark-names.ts'

const ATOM_PACK_KEYS = new Set<MdPackAttrs['key']>(['image', 'file', 'wikilink', 'math'])

function findAtomMark(marks: Mark.Set): Mark | undefined {
  return marks.find((mark) => isMarkOfTypes(mark, ATOM_MARK_NAMES))
}

function findOwnAtomPackAttr(marks: Mark.Set): MdPackAttrs | undefined {
  const pack = MdPack.isInSet(marks)
  if (!pack) return undefined
  return pack.value.find((entry) => ATOM_PACK_KEYS.has(entry.key))
}

export function hasSyntaxMark(marks: Mark.Set): boolean {
  return marks.some((mark) => isMarkOfTypes(mark, SYNTAX_MARK_NAMES))
}

export interface InlineRun {
  atom: Mark | undefined
  text: string
  children: Leaf<string>[]
}

/**
 * Group a textblock's text leaves into atom units and plain runs. A unit's
 * text leaves carry equal atom packs, while an identical neighbour's pack
 * differs by `slot`, so pack equality splits adjacent same-attrs units.
 */
export function groupInlineRuns(textblock: Plot): InlineRun[] {
  const runs: InlineRun[] = []
  let previousPack: MdPackAttrs | undefined
  for (const child of textblock.content) {
    if (!isTextLeaf(child) || child.param.length === 0) {
      previousPack = undefined
      continue
    }
    const atom = findAtomMark(child.marks)
    const pack = findOwnAtomPackAttr(child.marks)
    const last = runs.at(-1)
    const continuesUnit =
      atom != null &&
      last?.atom != null &&
      pack != null &&
      previousPack != null &&
      packAttrsEqual(pack, previousPack)
    previousPack = pack
    if (continuesUnit && last != null) {
      last.text += child.param
      last.children.push(child)
      continue
    }
    runs.push({ atom, text: child.param, children: [child] })
  }
  return runs
}
