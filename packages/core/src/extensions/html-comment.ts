import { GardState } from 'wordgard/state'

import type { MeowdownHTMLCommentAttrs } from './node-attrs.ts'
import { HTMLComment } from './schema.ts'

export type { MeowdownHTMLCommentAttrs } from './node-attrs.ts'

/**
 * A block-level HTML comment (`<!-- ... -->`) as an invisible, atomic node.
 *
 * Markdown is the source of truth, so a comment must survive a round-trip, but
 * a comment is, by definition, not rendered output. Rather than spilling the raw
 * `<!-- ... -->` into a paragraph (where it reads as body text), the parser maps
 * a `CommentBlock` onto this node: the text rides on the `content` attribute and
 * the node's shape hides it with `display: none`, so it stays in the document and
 * serializes back verbatim while never showing in the editor. Useful for
 * sentinel markers that tools embed around a region of a note.
 *
 * Only block-level comments (a `<!-- ... -->` that owns its line) become this
 * node. An inline comment in the middle of a paragraph is left as literal text,
 * and raw HTML blocks (`<div>…`) stay visible paragraphs: they can carry
 * content a reader expects to see.
 *
 * The node is a leaf (no editable content) and not selectable: it is an opaque,
 * invisible marker the cursor steps over rather than a block the user edits.
 *
 * The parse rule recovers the raw comment from the DOM after a copy and paste.
 */
export function defineHTMLComment(): GardState.Extension {
  return GardState.parseRule.of({
    selector: 'div[data-html-comment]',
    tag: HTMLComment,
    readElement: (element): MeowdownHTMLCommentAttrs => ({
      content: element.getAttribute('data-html-comment') ?? '',
    }),
  })
}
