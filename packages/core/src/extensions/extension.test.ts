import { describe, expect, it } from 'vitest'

import { nodes as n } from '../wordgard/commands-fixture.ts'
import { docToMarkdown } from '../wordgard/converters.ts'
import { documentSchema } from '../wordgard/schema.ts'
describe('Wordgard document schema', () => {
  it('builds a document covering every block type', () => {
    const doc = n.doc(
      n.heading({ level: 1 }, 'Title'),
      n.paragraph('A paragraph.'),
      n.blockquote(n.paragraph('A quote.')),
      n.list({ kind: 'bullet' }, n.paragraph('A bullet item.')),
      n.list({ kind: 'ordered', order: 1 }, n.paragraph('An ordered item.')),
      n.list({ kind: 'task', checked: false }, n.paragraph('A task item.')),
      n.codeBlock({ language: 'ts' }, 'const x = 1'),
      n.table(
        n.tableRow(n.tableHeaderCell(n.paragraph('H1')), n.tableHeaderCell(n.paragraph('H2'))),
        n.tableRow(n.tableCell(n.paragraph('A1')), n.tableCell(n.paragraph('B1'))),
      ),
      n.horizontalRule(),
      n.htmlComment({ content: '<!-- a comment -->' }),
    )

    const restored = documentSchema.docFromJSON(structuredClone(doc.toJSON()))
    expect(restored.eq(doc)).toBe(true)
    expect(docToMarkdown(restored)).toBe(
      [
        '# Title',
        '',
        'A paragraph.',
        '',
        '> A quote.',
        '',
        '- A bullet item.',
        '1. An ordered item.',
        '- [ ] A task item.',
        '',
        '```ts',
        'const x = 1',
        '```',
        '',
        '| H1 | H2 |',
        '| --- | --- |',
        '| A1 | B1 |',
        '',
        '---',
        '',
        '<!-- a comment -->',
        '',
      ].join('\n'),
    )
  })
})
