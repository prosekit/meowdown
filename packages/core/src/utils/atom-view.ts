import type { Wordgard } from 'wordgard/editor'

import { ATOM_VIEW_CLASS, ATOM_VIEW_PREVIEW_CLASS } from '../class-names.ts'

import type { PositionRange } from './range.ts'

/**
 * The source document range stored on an atom widget element via
 * `data-source-from` and `data-source-to`.
 */
export function getAtomViewSourceRange(element: Element): PositionRange | undefined {
  const host = element.closest('[data-source-from][data-source-to]')
  if (!host) return undefined
  const from = Number(host.getAttribute('data-source-from'))
  const to = Number(host.getAttribute('data-source-to'))
  if (!Number.isFinite(from) || !Number.isFinite(to)) return undefined
  return { from, to }
}

/**
 * The atom widget element (an image, file, or wiki link) whose source holds
 * `insidePos`.
 */
export function findAtomViewAt(wg: Wordgard, insidePos: number): Element | undefined | null {
  const candidates = wg.contentDOM.querySelectorAll('[data-source-from][data-source-to]')
  for (const el of candidates) {
    const from = Number(el.getAttribute('data-source-from'))
    const to = Number(el.getAttribute('data-source-to'))
    if (Number.isFinite(from) && Number.isFinite(to) && from <= insidePos && insidePos <= to) {
      return el
    }
  }
  return undefined
}

/**
 * The rendered preview of the atom widget whose source holds `insidePos`.
 */
export function findAtomPreviewElement(
  wg: Wordgard,
  insidePos: number,
): Element | undefined | null {
  const view = findAtomViewAt(wg, insidePos)
  if (!view) return undefined
  if (view.classList.contains(ATOM_VIEW_PREVIEW_CLASS)) return view
  return view.querySelector(`.${ATOM_VIEW_PREVIEW_CLASS}`) ?? view
}

/**
 * The document start position of the source of the atom widget that holds
 * `element`.
 */
export function getAtomViewSourcePos(_wg: Wordgard, element: Element): number | undefined {
  const range = getAtomViewSourceRange(element)
  if (range) return range.from
  const host = element.closest(`.${ATOM_VIEW_CLASS}, .${ATOM_VIEW_PREVIEW_CLASS}`)
  if (!host) return undefined
  const fromAttr = host.getAttribute('data-source-from')
  if (fromAttr == null) return undefined
  const from = Number(fromAttr)
  return Number.isFinite(from) ? from : undefined
}
