import { expect, it } from 'vitest'

import { setupHeadlessFixture } from '../testing/headless.ts'

import { NODE_NAMES } from './node-names.ts'

it('editor schema node names cover NODE_NAMES', () => {
  const { schema } = setupHeadlessFixture()
  const schemaNodeNames = schema.nodes.map((node) => node.name).sort()
  // Wordgard schema uses Doc/Text/LineBreak/Table/TableRow/Cell/HeaderCell plus Meowdown's
  // frontmatter leaf and custom plots.
  expect(schemaNodeNames).toEqual(
    [
      'Cell',
      'Doc',
      'HeaderCell',
      'LineBreak',
      'Table',
      'TableRow',
      'Text',
      'blockquote',
      'codeBlock',
      'frontmatter',
      'heading',
      'horizontalRule',
      'htmlComment',
      'list',
      'paragraph',
    ].sort(),
  )
  expect(NODE_NAMES.length).toBe(14)
})
