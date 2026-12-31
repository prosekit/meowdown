import type { InlineMark } from './inline-mark.ts'
import type { MarkChunk } from './mark-chunk.ts'
import { ATOM_MARK_NAMES, isMarkOfType, isMarkOfTypes, SYNTAX_MARK_NAMES } from './mark-names.ts'

const NO_MARKS: readonly InlineMark[] = []

function findAtomMark(marks: readonly InlineMark[]): InlineMark | undefined {
  return marks.find((mark) => isMarkOfTypes(mark, ATOM_MARK_NAMES))
}

/**
 * The unit's own pack: the innermost `mdPack` (outer entries belong to
 * enclosing units, and nothing nests inside an atom unit).
 */
export function findOwnPackMark(marks: readonly InlineMark[]): InlineMark | undefined {
  return marks.findLast((mark) => isMarkOfType(mark, 'mdPack'))
}

export function hasSyntaxMark(marks: readonly InlineMark[]): boolean {
  return marks.some((mark) => isMarkOfTypes(mark, SYNTAX_MARK_NAMES))
}

/**
 * A piece of a textblock's text with a uniform mark set.
 */
export interface InlineRunChild {
  text: string
  marks: readonly InlineMark[]
}

export interface InlineRun {
  atom: InlineMark | undefined
  text: string
  children: InlineRunChild[]
}

/**
 * Split a textblock's text at its chunk boundaries. Text outside every chunk
 * has no marks.
 */
function splitByChunks(text: string, chunks: readonly MarkChunk[]): InlineRunChild[] {
  const children: InlineRunChild[] = []
  let end = 0
  for (const [from, to, marks] of chunks) {
    if (from > end) children.push({ text: text.slice(end, from), marks: NO_MARKS })
    if (to > from) children.push({ text: text.slice(from, to), marks })
    end = to
  }
  if (end < text.length) children.push({ text: text.slice(end), marks: NO_MARKS })
  return children
}

/**
 * Group a textblock's text into atom units and plain runs. `chunks` are the
 * mark chunks of the textblock, with offsets into `text`. A unit's chunks
 * carry equal packs, while an identical neighbour's pack differs by `slot`, so
 * pack equality splits adjacent same-attrs units.
 */
export function groupInlineRuns(text: string, chunks: readonly MarkChunk[]): InlineRun[] {
  const runs: InlineRun[] = []
  let previousPack: InlineMark | undefined
  for (const child of splitByChunks(text, chunks)) {
    const atom = findAtomMark(child.marks)
    const pack = findOwnPackMark(child.marks)
    const last = runs.at(-1)
    const continuesUnit =
      atom != null &&
      last?.atom != null &&
      pack != null &&
      previousPack != null &&
      pack.eq(previousPack)
    previousPack = pack
    if (continuesUnit && last != null) {
      last.text += child.text
      last.children.push(child)
      continue
    }
    runs.push({ atom, text: child.text, children: [child] })
  }
  return runs
}
