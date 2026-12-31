import type { Node, Plot } from 'wordgard/doc'
import type { Transaction } from 'wordgard/state'

import {
  parseReferenceDefinition,
  type ReferenceDefinition,
  type ReferenceDefinitions,
} from './inline-parser.ts'
import { BlockCell, BlockHeaderCell, ListItem, Paragraph } from './schema.ts'

const indexes = new WeakMap<Plot.Doc, ReferenceDefinitions>()
const empty: ReferenceDefinitions = new Map()

const cache = new WeakMap<Plot, ReferenceDefinition | null>()

function definitionFor(node: Plot) {
  let value = cache.get(node)
  if (value === undefined) {
    value = parseReferenceDefinition(node.textContent()) ?? null
    cache.set(node, value)
  }
  return value
}

export function isReferenceDefinitionNode(node: Node, parent: Node | null, index: number) {
  if (!node.isPlot || node.type !== Paragraph.type) return false
  if (parent?.type === BlockCell.type || parent?.type === BlockHeaderCell.type) return false
  if (index === 0 && parent?.isPlot && parent.tag.is(ListItem) && parent.tag.param.kind === 'task')
    return false
  return definitionFor(node) !== null
}

export function collectReferenceDefinitions(doc: Plot.Doc) {
  const nodes = new Set<Plot>()
  const result = new Map<string, ReferenceDefinition>()
  doc.iterate((node, _pos, parent, index) => {
    if (!node.isPlot) return
    if (node.type === BlockCell.type || node.type === BlockHeaderCell.type) return false
    if (node.type !== Paragraph.type) return
    if (!isReferenceDefinitionNode(node, parent, index)) return false
    const definition = definitionFor(node)
    if (definition) nodes.add(node)
    if (definition && !result.has(definition.key)) result.set(definition.key, definition)
    return false
  })
  return { nodes, definitions: result }
}

function collect(doc: Plot.Doc) {
  const { definitions } = collectReferenceDefinitions(doc)
  return definitions.size > 0 ? definitions : empty
}

export function references(doc: Plot.Doc) {
  let index = indexes.get(doc)
  if (!index) indexes.set(doc, (index = collect(doc)))
  return index
}

export function updateReferences(transaction: Transaction) {
  const before = transaction.startState.doc
  const after = transaction.newDoc
  const previous = references(before)
  const existing = indexes.get(after)
  if (existing) return existing !== previous
  let refresh = false
  function inspect(doc: Plot.Doc, from: number, to: number) {
    doc.iterate(from, to, (node, pos) => {
      if (!node.isPlot) return
      if (pos >= from && pos < to && node.tag.is(ListItem) && node.tag.param.kind === 'task') {
        const first = node.firstChild
        if (first?.isPlot && first.type === Paragraph.type && definitionFor(first)) refresh = true
      }
      if (node.type !== Paragraph.type) return
      if (node.textContent().includes(']:')) refresh = true
      return false
    })
  }
  transaction.changes.iterChangedRanges((from, to, start, end) => {
    inspect(before, from, to)
    inspect(after, start, end)
  })
  const next = refresh ? collect(after) : previous
  indexes.set(after, next)
  return next !== previous
}
