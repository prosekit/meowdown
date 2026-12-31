import type { Plot } from 'wordgard/doc'

/**
 * Names of the marks at the given absolute position, sorted.
 */
export function marksAt(doc: Plot.Doc, pos: number): string[] {
  return doc
    .resolve(pos)
    .marks()
    .map((m) => m.type.name)
    .sort()
}
