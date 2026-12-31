import type { Plot } from 'wordgard/doc'
import type { Transaction } from 'wordgard/state'

import {
  parseReferenceDefinition,
  type ReferenceDefinition,
  type ReferenceDefinitions,
} from './inline-parser.ts'
import { BlockCell, BlockHeaderCell, ListItem, Paragraph } from './schema.ts'

const indexes = new WeakMap<Plot.Doc, ReferenceDefinitions>()
const empty: ReferenceDefinitions = new Map()

function collect(doc: Plot.Doc) {
  const result = new Map<string, ReferenceDefinition>()
  doc.iterate((node, _pos, parent, index) => {
    if (!node.isPlot) return
    if (node.type === BlockCell.type || node.type === BlockHeaderCell.type) return false
    if (node.type !== Paragraph.type) return
    if (index === 0 && parent?.tag.is(ListItem) && parent.tag.param.kind === 'task') return false
    const definition = parseReferenceDefinition(node.textContent())
    if (definition && !result.has(definition.key)) result.set(definition.key, definition)
    return false
  })
  return result.size > 0 ? result : empty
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
  let refresh = false
  function inspect(doc: Plot.Doc, from: number, to: number) {
    doc.iterate(from, to, (node) => {
      if (!node.isPlot || node.type !== Paragraph.type) return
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
