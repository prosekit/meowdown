import type { Plot } from 'wordgard/doc'
import { GardState } from 'wordgard/state'

/**
 * The raw YAML frontmatter body, stored verbatim (the text between the opening
 * and closing `---` fences, without a trailing newline).
 *
 * - `null` means the document has no frontmatter (the default).
 * - `''` means an empty frontmatter block (`---\n---`).
 * - any other string is the body, which may contain newlines.
 */
export type Frontmatter = string | null

export interface DocFrontmatter {
  readonly frontmatter: Frontmatter
  /**
   * Whether the first block starts right under the closing fence.
   */
  readonly frontmatterTight: boolean
}

const EMPTY_FRONTMATTER: DocFrontmatter = { frontmatter: null, frontmatterTight: false }

// A Wordgard document plot has no parameter and no marks, so the frontmatter
// lives next to the document object.
const frontmatterByDoc = new WeakMap<Plot.Doc, DocFrontmatter>()

export function getDocFrontmatter(doc: Plot.Doc): DocFrontmatter {
  return frontmatterByDoc.get(doc) ?? EMPTY_FRONTMATTER
}

export function setDocFrontmatter(doc: Plot.Doc, value: Partial<DocFrontmatter>): Plot.Doc {
  const frontmatter = value.frontmatter ?? null
  const frontmatterTight = !!value.frontmatterTight
  if (frontmatter == null && !frontmatterTight) {
    frontmatterByDoc.delete(doc)
  } else {
    frontmatterByDoc.set(doc, { frontmatter, frontmatterTight })
  }
  return doc
}

/**
 * Carries the frontmatter from each document to the document that a
 * transaction creates from it.
 */
export const frontmatterField: GardState.Field<DocFrontmatter> =
  /* @__PURE__ */ GardState.Field.define({
    name: 'meowdown-frontmatter',
    create: (state) => getDocFrontmatter(state.doc),
    update: (value, transaction) => {
      if (transaction.docChanged && value !== EMPTY_FRONTMATTER) {
        frontmatterByDoc.set(transaction.newDoc, value)
      }
      return value
    },
  })
