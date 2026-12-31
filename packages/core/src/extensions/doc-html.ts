import { isElementLike } from '@ocavue/utils'
import type { Plot } from 'wordgard/doc'
import type { GardState } from 'wordgard/state'

import { getNodeBuilders } from './builders.ts'
import { nodesToClipboardDOM } from './clipboard-dom.ts'
import { parseClipboardDOM } from './clipboard-parse.ts'
import { sliceRange } from './clipboard-slice.ts'

// In these elements, white space between the children is not content.
const BLOCK_CONTAINER_SELECTOR = 'body, div, blockquote, ul, ol, li, table, thead, tbody, tfoot, tr'

function removeLayoutWhiteSpace(container: Element): void {
  const parents = [container, ...container.querySelectorAll(BLOCK_CONTAINER_SELECTOR)]
  for (const parent of parents) {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE && !child.nodeValue?.trim()) child.remove()
    }
  }
}

/**
 * Render the document as semantic HTML, the same HTML that a copy of the whole
 * document writes. `docFromHTML` reads it back without a loss of text.
 */
export function docToHTML(state: GardState): string {
  const { content, getChunks } = sliceRange(state, 0, state.doc.contentLength)
  const container = document.createElement('div')
  container.append(...nodesToClipboardDOM(content, getChunks))
  return container.outerHTML
}

/**
 * Read a document from HTML, or from the children of an element. The text of a
 * block is its Markdown source.
 */
export function docFromHTML(html: string | Element): Plot.Doc {
  const container = isElementLike(html)
    ? (html.cloneNode(true) as Element)
    : new window.DOMParser().parseFromString(html, 'text/html').body
  removeLayoutWhiteSpace(container)
  return getNodeBuilders().doc(...parseClipboardDOM(container))
}
