import { expect, it } from 'vitest'

import { getNodeBuilders } from './builders.ts'
import { getNodeName } from './doc-json.ts'
import { createMeowdownEditor } from './extension.ts'
import { NODE_NAMES } from './node-names.ts'
import { LineBreak } from './schema.ts'

it('editor schema node types match NODE_NAMES exactly', () => {
  const nodes = getNodeBuilders()
  const samples = [
    nodes.doc(),
    nodes.text('text'),
    nodes.paragraph(),
    nodes.heading(),
    nodes.blockquote(nodes.paragraph()),
    nodes.list(),
    nodes.codeBlock(),
    nodes.horizontalRule(),
    nodes.htmlComment({ content: '' }),
    nodes.table(nodes.tableRow(nodes.tableCell())),
    nodes.tableRow(nodes.tableCell()),
    nodes.tableCell(),
    nodes.tableHeaderCell(),
  ]
  expect(samples.map(getNodeName)).toEqual([...NODE_NAMES])

  // A line break has no node name: the JSON form keeps it as `\n` in a text node.
  const schemaTypes = createMeowdownEditor().state.schema.nodes.map((type) => type.name)
  const sampleTypes = [...samples, LineBreak].map((node) => node.type.name)
  expect(schemaTypes.toSorted()).toEqual(sampleTypes.toSorted())
})
