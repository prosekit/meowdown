import { expect, it } from 'vitest'

import { documentSchema } from '../wordgard/schema.ts'
it('has the expected Wordgard schema node names', () => {
  expect(documentSchema.nodes.map((node) => node.name).sort()).toEqual(
    [
      'Doc',
      'Text',
      'Paragraph',
      'Heading',
      'Blockquote',
      'ListItem',
      'CodeBlock',
      'HorizontalRule',
      'HTMLComment',
      'Table',
      'TableRow',
      'Cell',
      'HeaderCell',
      'LineBreak',
      'Frontmatter',
    ].sort(),
  )
})
