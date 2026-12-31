import { gfmParser, LEZER_NODE_IDS, type SyntaxNode } from '@meowdown/markdown'
import { decodeString } from 'micromark-util-decode-string'
import { normalizeIdentifier } from 'micromark-util-normalize-identifier'
import type { Node, Plot } from 'wordgard/doc'
import type { Transaction } from 'wordgard/state'

import {
  Cell,
  getPlotText,
  HeaderCell,
  MeowdownCodeBlock,
  MeowdownList,
  MeowdownParagraph,
  type MeowdownListParam,
} from '../schema/index.ts'

export interface ReferenceDefinition {
  key: string
  href: string
  title: string
}

export type ReferenceDefinitions = ReadonlyMap<string, ReferenceDefinition>

export interface ReferenceDefinitionIndex {
  definitions: ReferenceDefinitions
  nodes: ReadonlySet<Plot>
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
  if (parent == null) return true
  if (parent.type === Cell.type || parent.type === HeaderCell.type) return false
  // A task checkbox precedes the first paragraph in Markdown source but lives
  // on the parent list param in Wordgard. The paragraph text `[doc]: /url`
  // therefore comes from `- [ ] [doc]: /url` and is not a definition.
  if (parent.type === MeowdownList) {
    const param = parent.tag.param as MeowdownListParam
    return param.kind !== 'task' || index > 0
  }
  return true
}

function isDefinitionTextblock(node: Node, parent: Plot | null, index: number): node is Plot {
  return node.isPlot && node.type === MeowdownParagraph.type && isDefinitionContainer(parent, index)
}

const definitionCache = new WeakMap<Plot, ReferenceDefinition | undefined>()

function getDefinition(
  node: Node,
  parent: Plot | null,
  index: number,
): ReferenceDefinition | undefined {
  if (!isDefinitionTextblock(node, parent, index)) return
  if (definitionCache.has(node)) return definitionCache.get(node)

  const definition = parseReferenceDefinition(getPlotText(node))
  definitionCache.set(node, definition)
  return definition
}

export function isReferenceDefinitionNode(node: Node, parent: Plot | null, index: number): boolean {
  return getDefinition(node, parent, index) != null
}

export function collectReferenceDefinitions(doc: Plot.Doc): ReferenceDefinitionIndex {
  const definitions = new Map<string, ReferenceDefinition>()
  const nodes = new Set<Plot>()

  doc.iterate((node, _position, parent, index) => {
    if (!node.isPlot) return false
    if (node.type === MeowdownCodeBlock) return false
    if (!node.isTextblock) return true

    const definition = getDefinition(node, parent, index)
    if (definition != null) {
      nodes.add(node)
      if (!definitions.has(definition.key)) {
        definitions.set(definition.key, definition)
      }
    }
    return false
  })

  return { definitions, nodes }
}

function rangeHasDefinitionCandidate(doc: Plot.Doc, from: number, to: number): boolean {
  const docLength = doc.length
  let found = false
  doc.iterate(
    Math.max(0, from - 1),
    Math.min(docLength, to + 1),
    (node, _position, parent, index) => {
      if (found || !node.isPlot || node.type === MeowdownCodeBlock) return false
      if (!node.isTextblock) return true
      if (
        isDefinitionTextblock(node, parent, index) &&
        (definitionCache.has(node)
          ? definitionCache.get(node) != null
          : mayBeReferenceDefinition(getPlotText(node)))
      ) {
        found = true
      }
      return false
    },
  )
  return found
}

function isUnrelatedListTagChange(
  oldDoc: Plot.Doc,
  oldStart: number,
  oldEnd: number,
  newDoc: Plot.Doc,
  newStart: number,
  newEnd: number,
): boolean {
  if (oldEnd - oldStart !== 1 || newEnd - newStart !== 1) return false
  const oldNode = oldDoc.resolve(oldStart).nodeAfter
  const newNode = newDoc.resolve(newStart).nodeAfter
  if (
    !oldNode?.isPlot ||
    oldNode.type !== MeowdownList ||
    !newNode?.isPlot ||
    newNode.type !== MeowdownList
  ) {
    return false
  }
  const oldIsTask = (oldNode.tag.param as MeowdownListParam).kind === 'task'
  const newIsTask = (newNode.tag.param as MeowdownListParam).kind === 'task'
  return oldIsTask === newIsTask
}

function transactionTouchesDefinitions(transaction: Transaction): boolean {
  let touched = false
  transaction.changes.iterChangedRanges((oldStart, oldEnd, newStart, newEnd) => {
    if (touched) return
    if (
      isUnrelatedListTagChange(
        transaction.startState.doc,
        oldStart,
        oldEnd,
        transaction.newDoc,
        newStart,
        newEnd,
      )
    ) {
      return
    }
    touched =
      rangeHasDefinitionCandidate(transaction.startState.doc, oldStart, oldEnd) ||
      rangeHasDefinitionCandidate(transaction.newDoc, newStart, newEnd)
  })
  return touched
}

export function updateReferenceDefinitions(
  previous: ReferenceDefinitionIndex,
  transaction: Transaction,
  doc: Plot.Doc,
): ReferenceDefinitionIndex {
  if (!transaction.docChanged || !transactionTouchesDefinitions(transaction)) return previous
  return collectReferenceDefinitions(doc)
}
