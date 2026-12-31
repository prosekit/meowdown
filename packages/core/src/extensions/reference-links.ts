import { gfmParser, LEZER_NODE_IDS, type SyntaxNode } from '@meowdown/markdown'
import { decodeString } from 'micromark-util-decode-string'
import { normalizeIdentifier } from 'micromark-util-normalize-identifier'
import type { Node, Plot } from 'wordgard/doc'
import type { Transaction } from 'wordgard/state'

import { Cell, CodeBlock, HeaderCell, List, Paragraph } from './schema.ts'

export interface ReferenceDefinition {
  key: string
  href: string
  title: string
}

export type ReferenceDefinitions = ReadonlyMap<string, ReferenceDefinition>

export interface ReferenceDefinitionIndex {
  definitions: ReferenceDefinitions
  nodes: ReadonlyMap<Plot, ReferenceDefinition>
}

const MAX_DEFINITION_LENGTH = 1_024

export function normalizeReferenceLabel(label: string): string {
  return normalizeIdentifier(label)
}

function mayBeReferenceDefinition(text: string): boolean {
  if (text.length > MAX_DEFINITION_LENGTH) return false
  const first = text.search(/\S/)
  if (first < 0 || text.charCodeAt(first) !== 91) return false
  return text.includes(']:', first + 1)
}

function getReferenceNode(text: string): SyntaxNode | undefined {
  if (!mayBeReferenceDefinition(text)) return

  const root = gfmParser.parse(text).topNode
  const reference = root.firstChild
  if (reference?.type.id !== LEZER_NODE_IDS.LinkReference) return
  if (reference.nextSibling != null) return
  return reference
}

function decodeDestination(raw: string): string {
  const value = raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw
  return decodeString(value)
}

function decodeTitle(raw: string): string {
  return raw.length < 2 ? '' : decodeString(raw.slice(1, -1))
}

export function parseReferenceDefinition(text: string): ReferenceDefinition | undefined {
  const reference = getReferenceNode(text)
  if (reference == null) return

  const label = reference.getChild('LinkLabel')
  const destination = reference.getChild('URL')
  if (label == null || destination == null) return

  const key = normalizeReferenceLabel(text.slice(label.from + 1, label.to - 1))
  if (key === '') return

  const title = reference.getChild('LinkTitle')
  return {
    key,
    href: decodeDestination(text.slice(destination.from, destination.to)),
    title: title == null ? '' : decodeTitle(text.slice(title.from, title.to)),
  }
}

function isDefinitionContainer(parent: Plot | null, index: number): boolean {
  if (parent == null || parent.isDoc) return true
  // A task checkbox precedes the first paragraph in Markdown source but lives
  // on the parent list attrs in the document. The paragraph text `[doc]: /url`
  // therefore comes from `- [ ] [doc]: /url` and is not a definition.
  const tag = parent.tag
  return !tag.is(List) || tag.param.kind !== 'task' || index > 0
}

function isDefinitionTextblock(node: Plot, parent: Plot | null, index: number): boolean {
  return node.type === Paragraph.type && isDefinitionContainer(parent, index)
}

// Rejects most paragraphs without joining their text.
function startsWithBracket(textblock: Plot): boolean {
  const first = textblock.content.at(0)
  if (!first?.isLeaf || !first.isText) return first != null
  const text = (first.param as string).trimStart()
  return text === '' || text.startsWith('[')
}

export function isReferenceDefinitionNode(node: Plot, parent: Plot | null, index: number): boolean {
  return (
    isDefinitionTextblock(node, parent, index) &&
    startsWithBracket(node) &&
    parseReferenceDefinition(node.textContent()) != null
  )
}

/**
 * Like {@link isReferenceDefinitionNode}, for a node of the document that
 * `definitionIndex` describes.
 */
export function isIndexedReferenceDefinition(
  definitionIndex: ReferenceDefinitionIndex,
  node: Plot,
  parent: Plot | null,
  index: number,
): boolean {
  return definitionIndex.nodes.has(node) && isDefinitionTextblock(node, parent, index)
}

function isOpaque(node: Node): boolean {
  return (
    node.isLeaf ||
    node.type === CodeBlock ||
    node.type === Cell.type ||
    node.type === HeaderCell.type
  )
}

/**
 * Collect the definitions in `doc`. The nodes that `previous` already holds are
 * not parsed again.
 */
export function collectReferenceDefinitions(
  doc: Plot,
  previous?: ReferenceDefinitionIndex,
): ReferenceDefinitionIndex {
  const definitions = new Map<string, ReferenceDefinition>()
  const nodes = new Map<Plot, ReferenceDefinition>()

  doc.iterate((node, _position, parent, index) => {
    if (isOpaque(node) || !node.isPlot) return false
    if (!node.isTextblock) return true
    if (!isDefinitionTextblock(node, parent, index) || !startsWithBracket(node)) return false

    const definition = previous?.nodes.get(node) ?? parseReferenceDefinition(node.textContent())
    if (definition != null) {
      nodes.set(node, definition)
      if (!definitions.has(definition.key)) {
        definitions.set(definition.key, definition)
      }
    }
    return false
  })

  return { definitions, nodes }
}

function rangeHasDefinition(
  doc: Plot,
  from: number,
  to: number,
  isDefinition: (textblock: Plot) => boolean,
): boolean {
  let found = false
  doc.iterate(
    Math.max(0, from - 1),
    Math.min(doc.contentLength, to + 1),
    (node, _position, parent, index) => {
      if (found || isOpaque(node) || !node.isPlot) return false
      if (!node.isTextblock) return true
      if (isDefinitionTextblock(node, parent, index) && isDefinition(node)) found = true
      return false
    },
  )
  return found
}

function transactionTouchesDefinitions(
  previous: ReferenceDefinitionIndex,
  transaction: Transaction,
): boolean {
  let touched = false
  transaction.changes.iterChangedRanges((oldStart, oldEnd, newStart, newEnd) => {
    touched ||=
      rangeHasDefinition(transaction.startState.doc, oldStart, oldEnd, (textblock) => {
        return previous.nodes.has(textblock)
      }) ||
      rangeHasDefinition(transaction.newDoc, newStart, newEnd, (textblock) => {
        return startsWithBracket(textblock) && mayBeReferenceDefinition(textblock.textContent())
      })
  })
  return touched
}

function isSameIndex(left: ReferenceDefinitionIndex, right: ReferenceDefinitionIndex): boolean {
  if (left.nodes.size !== right.nodes.size) return false
  if (left.definitions.size !== right.definitions.size) return false
  for (const node of left.nodes.keys()) {
    if (!right.nodes.has(node)) return false
  }
  for (const [key, definition] of left.definitions) {
    if (right.definitions.get(key) !== definition) return false
  }
  return true
}

export function updateReferenceDefinitions(
  previous: ReferenceDefinitionIndex,
  transaction: Transaction,
  doc: Plot,
): ReferenceDefinitionIndex {
  if (!transaction.docChanged || !transactionTouchesDefinitions(previous, transaction))
    return previous
  const current = collectReferenceDefinitions(doc, previous)
  return isSameIndex(previous, current) ? previous : current
}
