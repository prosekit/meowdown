import { isNodeOfType } from '@meowdown/core'
import { Elt, serialize, type Node, type Plot } from 'wordgard/doc'

/**
 * Convert the attributes of an element to an object.
 */
export function getElementAttributes({ attrs }: Elt): Record<string, string> {
  const attributes: Record<string, string> = {}
  for (let i = 0; i < attrs.length; i += 2) attributes[attrs[i]] = attrs[i + 1]
  return attributes
}

function getShapeElement(node: Node): Elt {
  const { shape } = node.type.spec
  if ('structure' in shape) {
    const { structure } = shape
    return typeof structure === 'function' ? structure(node.tag.param) : structure
  }
  // The serializer adds the attributes of the marks (the column alignment of a
  // table cell), but it also fills the hole.
  const element = serialize.node(node.isPlot ? node.tag.create() : node)
  if (typeof element === 'string') return Elt.mk('span', [element])
  return node.isPlot ? Elt.create(element.tagName, element.attrs, [0]) : element
}

/**
 * Apply what the attributes of a list item do not tell. The editor does this
 * with decorations. An item that starts with another item shows no marker.
 */
function applyListContent(element: Elt, node: Plot): Elt {
  const attributes = getElementAttributes(element)
  let children = element.children
  if (node.content.length >= 2) attributes['data-list-collapsable'] = ''
  if (node.firstChild && isNodeOfType(node.firstChild, 'list')) {
    delete attributes['data-list-kind']
    children = children.filter((child) => child instanceof Elt && child.hasContent)
  }
  return Elt.mk(element.tagName, attributes, children)
}

/**
 * Get the element that the editor renders for `node`, with a hole (`0`) for the
 * content.
 */
export function getNodeElement(node: Node): Elt {
  const element = getShapeElement(node)
  return node.isPlot && isNodeOfType(node, 'list') ? applyListContent(element, node) : element
}
