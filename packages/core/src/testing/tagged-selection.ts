import type { Plot } from 'wordgard/doc'
import { GardSelection, GardState } from 'wordgard/state'

const TAG_PATTERN = /<([ab])>/g

/**
 * Remove the `<a>` and `<b>` tags from the text of `doc`. `<a>` marks the
 * selection anchor (or a caret), and `<b>` marks the selection head.
 */
export function extractTaggedSelection(doc: Plot.Doc): {
  doc: Plot.Doc
  selection: GardSelection | undefined
} {
  const changes: Array<{ from: number; to: number }> = []
  let anchor: number | undefined
  let head: number | undefined
  let removed = 0
  doc.iterate((node, position) => {
    if (!node.isLeaf || !node.isText) return
    const text = node.param as string
    for (const match of text.matchAll(TAG_PATTERN)) {
      const from = position + match.index
      if (match[1] === 'a') anchor = from - removed
      else head = from - removed
      changes.push({ from, to: from + 3 })
      removed += 3
    }
  })
  if (changes.length === 0) return { doc, selection: undefined }
  const state = GardState.create({ doc })
  const next = state.update({ changes }).newDoc
  anchor ??= head
  if (anchor == null) return { doc: next, selection: undefined }
  return { doc: next, selection: GardSelection.range(anchor, head ?? anchor) }
}
