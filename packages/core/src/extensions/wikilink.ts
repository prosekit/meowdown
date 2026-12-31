import type { GardState } from 'wordgard/state'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_CONTENT_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  WIKILINK_VIEW_CLASS,
  WIKILINK_VIEW_CONTENT_CLASS,
  WIKILINK_VIEW_LABEL_CLASS,
  WIKILINK_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'
import { defineAtomView, type AtomPreview } from '../utils/atom-view.ts'

import type { MdWikilinkAttrs } from './inline-marks.ts'

/**
 * What {@link WikilinkResolver} sees for one `[[...]]` wikilink.
 */
export interface WikilinkPayload {
  /**
   * The text between the brackets, trimmed. Meowdown reads no syntax inside
   * it: an alias form such as `[[target|alias]]` arrives here whole.
   */
  target: string
}

/**
 * A resolved wikilink.
 */
export interface WikilinkResolution {
  /**
   * Target passed to click and hover handlers. Defaults to the bracketed text.
   */
  target?: string | undefined
  /**
   * Label shown in place of the source. Defaults to the target.
   */
  display?: string | undefined
}

/**
 * Resolves one `[[...]]` wikilink into the target its handlers receive and
 * the label its chip shows; the Markdown source stays as written. Return
 * `undefined` to use the bracketed text as both. The resolver participates
 * in the parse cache, so it must be pure: the same payload must always
 * return the same result.
 */
export type WikilinkResolver = (link: WikilinkPayload) => WikilinkResolution | undefined

/**
 * Host options for wikilink parsing.
 */
export interface WikilinkOptions {
  resolveWikilink?: WikilinkResolver | undefined
}

function renderWikilink(attrs: MdWikilinkAttrs): AtomPreview<MdWikilinkAttrs> {
  const preview = document.createElement('span')
  preview.className = `${WIKILINK_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS}`
  preview.contentEditable = 'false'
  preview.dataset.testid = 'wikilink'

  const label = document.createElement('span')
  label.className = WIKILINK_VIEW_LABEL_CLASS
  label.contentEditable = 'false'
  label.textContent = attrs.display || attrs.target
  preview.appendChild(label)

  return { dom: preview }
}

/**
 * Render `[[...]]` as an immutable inline label standing in for the raw source.
 * The source stays in the document, hidden by `style.css`. The
 * single-caret-stop behavior comes from the shared `defineAtomMarkNavigation`
 * in the editor extension, which treats `mdWikilink` (and `mdImage`) as one
 * unit.
 */
export function defineWikilink(): GardState.Extension {
  return defineAtomView<MdWikilinkAttrs>({
    name: 'mdWikilink',
    viewClass: `${WIKILINK_VIEW_CLASS} ${ATOM_VIEW_CLASS}`,
    contentClass: `${WIKILINK_VIEW_CONTENT_CLASS} ${ATOM_VIEW_CONTENT_CLASS}`,
    render: renderWikilink,
  })
}
