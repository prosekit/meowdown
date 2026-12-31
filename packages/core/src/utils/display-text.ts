import type { GardState } from 'wordgard/state'

import { getTextblockChunks } from '../extensions/inline-mark-plugin.ts'
import type { InlineMark } from '../extensions/inline-mark.ts'
import type {
  MdFileAttrs,
  MdImageAttrs,
  MdMathAttrs,
  MdWikilinkAttrs,
} from '../extensions/inline-marks.ts'
import { groupInlineRuns, hasSyntaxMark } from '../extensions/inline-runs.ts'
import type { MarkName } from '../extensions/mark-names.ts'

function getAtomDisplayText(atom: InlineMark): string {
  const markName: MarkName = atom.type.name
  switch (markName) {
    case 'mdWikilink': {
      const attrs = atom.attrs as object as MdWikilinkAttrs
      return attrs.display || attrs.target
    }
    case 'mdImage':
      return (atom.attrs as object as MdImageAttrs).alt
    case 'mdFile':
      return (atom.attrs as object as MdFileAttrs).name
    case 'mdMath':
      return (atom.attrs as object as MdMathAttrs).formula
    default:
      return ''
  }
}

/**
 * The textblock after `pos` as its live-preview marks display it: syntax runs
 * are omitted and each atom unit is replaced by its display text. Returns `''`
 * when no textblock starts at `pos`.
 */
export function getTextblockDisplayText(state: GardState, pos: number): string {
  const textblock = state.doc.resolvePlot(pos)
  if (!textblock?.node.isTextblock) return ''
  let output = ''
  for (const run of groupInlineRuns(
    textblock.node.textContent(),
    getTextblockChunks(state, textblock),
  )) {
    if (run.atom != null) {
      output += getAtomDisplayText(run.atom)
      continue
    }
    for (const child of run.children) {
      if (!hasSyntaxMark(child.marks)) output += child.text
    }
  }
  return output
}
