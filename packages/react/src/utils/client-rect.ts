export interface Rect {
  top: number
  right: number
  bottom: number
  left: number
}

function unionRects(rects: readonly Rect[]): Rect {
  return {
    top: Math.min(...rects.map((rect) => rect.top)),
    right: Math.max(...rects.map((rect) => rect.right)),
    bottom: Math.max(...rects.map((rect) => rect.bottom)),
    left: Math.min(...rects.map((rect) => rect.left)),
  }
}

/**
 * Like `element.getBoundingClientRect`, but an element with
 * `display: contents` has the box of its children.
 */
export function getClientRect(element: Element): Rect {
  if (element.getClientRects().length === 0 && element.children.length > 0) {
    return unionRects([...element.children].map(getClientRect))
  }
  return element.getBoundingClientRect()
}

/**
 * The box of an element with its margins, or its outline where that is larger.
 */
export function getOuterRect(element: Element): Rect {
  const rect = getClientRect(element)
  const style = getComputedStyle(element)
  const parse = (value: string) => Number.parseFloat(value) || 0
  const outline = Math.max(parse(style.outlineWidth) + parse(style.outlineOffset), 0)
  return {
    top: rect.top - Math.max(parse(style.marginTop), outline),
    right: rect.right + Math.max(parse(style.marginRight), outline),
    bottom: rect.bottom + Math.max(parse(style.marginBottom), outline),
    left: rect.left - Math.max(parse(style.marginLeft), outline),
  }
}
