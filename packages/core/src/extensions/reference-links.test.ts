import { describe, expect, it } from 'vitest'
import { GardState } from 'wordgard/state'

import { markdownToDoc } from '../wordgard/converters.ts'
import { normalizeReferenceLabel, parseReferenceDefinition } from '../wordgard/inline-parser.ts'
import { defineInline } from '../wordgard/inline.ts'
import { collectReferenceDefinitions, references } from '../wordgard/references.ts'
import { schema, ListItem, type ListItemAttrs } from '../wordgard/schema.ts'

describe('normalizeReferenceLabel', () => {
  it('collapses whitespace and applies Unicode case folding', () => {
    expect(normalizeReferenceLabel('  A\t multi\nLINE  ')).toBe('A MULTI LINE')
    expect(normalizeReferenceLabel('Straße')).toBe(normalizeReferenceLabel('STRASSE'))
  })

  it('keeps escaped punctuation distinct', () => {
    expect(normalizeReferenceLabel(String.raw`foo\!`)).not.toBe(normalizeReferenceLabel('foo!'))
  })
})

describe('parseReferenceDefinition', () => {
  it('parses an angle destination and title', () => {
    expect(parseReferenceDefinition('[Plan]: <docs/Q3 plan.md> "Quarterly plan"')).toEqual({
      key: 'PLAN',
      href: 'docs/Q3 plan.md',
      title: 'Quarterly plan',
    })
  })

  it('parses a title on the following line', () => {
    expect(parseReferenceDefinition("[Plan]: docs/plan.md\n  'Quarterly plan'")).toEqual({
      key: 'PLAN',
      href: 'docs/plan.md',
      title: 'Quarterly plan',
    })
  })

  it('decodes character references', () => {
    expect(parseReferenceDefinition('[Plan]: docs/A&amp;B.md "A&#x26;B"')).toEqual({
      key: 'PLAN',
      href: 'docs/A&B.md',
      title: 'A&B',
    })
  })

  it('accepts an empty destination', () => {
    expect(parseReferenceDefinition('[empty]: <>')).toEqual({
      key: 'EMPTY',
      href: '',
      title: '',
    })
  })

  it('rejects ordinary and incomplete text', () => {
    expect(parseReferenceDefinition('Read [Plan][plan].')).toBeUndefined()
    expect(parseReferenceDefinition('[Plan]:')).toBeUndefined()
    expect(parseReferenceDefinition('[Plan] /docs')).toBeUndefined()
  })

  it('accepts the longest label supported by Lezer', () => {
    const label = 'a'.repeat(998)
    expect(parseReferenceDefinition(`[${label}]: /docs`)?.href).toBe('/docs')
  })

  it('accepts a label at the CommonMark limit', () => {
    const label = 'a'.repeat(999)
    expect(parseReferenceDefinition(`[${label}]: /docs`)?.href).toBe('/docs')
  })

  it('rejects a label longer than the CommonMark limit', () => {
    const label = 'a'.repeat(1_000)
    expect(parseReferenceDefinition(`[${label}]: /docs`)).toBeUndefined()
  })

  it('skips definition-shaped blocks longer than the parser budget', () => {
    const destination = 'a'.repeat(1_024)
    expect(parseReferenceDefinition(`[doc]: /${destination}`)).toBeUndefined()
  })
})

describe('collectReferenceDefinitions', () => {
  it('collects definitions document-wide and keeps the first duplicate', () => {
    const doc = markdownToDoc(
      [
        'Read [Plan][plan].',
        '',
        '[PLAN]: docs/first.md "First"',
        '',
        '[plan]: docs/second.md',
      ].join('\n'),
    )

    const index = collectReferenceDefinitions(doc)
    expect([...index.definitions.values()]).toEqual([
      { key: 'PLAN', href: 'docs/first.md', title: 'First' },
    ])
    expect(index.nodes.size).toBe(2)
  })

  it('rejects headings, table cells, and the task marker paragraph', () => {
    const doc = markdownToDoc(
      [
        '# [heading]: /heading',
        '',
        '| Cell |',
        '| --- |',
        '| [table]: /table |',
        '',
        '- [ ] [task]: /task',
        '',
        '- [ ] task body',
        '',
        '  [task-child]: /task-child',
        '',
        '> [quote]: /quote',
        '',
        '- [bullet]: /bullet',
      ].join('\n'),
    )

    expect([...collectReferenceDefinitions(doc).definitions.keys()]).toEqual([
      'TASK-CHILD',
      'QUOTE',
      'BULLET',
    ])
  })

  it('reuses cached definitions for unchanged paragraph nodes', () => {
    const doc = markdownToDoc('[doc]: /docs')
    const first = collectReferenceDefinitions(doc).definitions.get('DOC')
    const second = collectReferenceDefinitions(doc).definitions.get('DOC')
    expect(second).toBe(first)
  })
})

describe('updateReferences', () => {
  function updateList(source: string, attrs: Partial<ListItemAttrs>) {
    const state = GardState.create({ doc: markdownToDoc(source), config: [schema, defineInline()] })
    const previous = references(state.doc)
    const item = state.doc.content[0]
    if (!item.isPlot || !item.tag.is(ListItem)) throw new Error('Expected list item')
    const next = state.update({
      changes: { from: 0, to: 1, insert: [ListItem.of({ ...item.tag.param, ...attrs })] },
    }).state
    return { previous, current: references(next.doc) }
  }

  it('rebuilds when changing a list kind makes its definition eligible', () => {
    const { previous, current } = updateList('- [ ] [doc]: /docs', { kind: 'bullet' })
    expect(previous.has('DOC')).toBe(false)
    expect(current).not.toBe(previous)
    expect(current.get('DOC')?.href).toBe('/docs')
  })

  it('removes a definition when a bullet becomes a task', () => {
    const { previous, current } = updateList('- [doc]: /docs', { kind: 'task' })
    expect(previous.has('DOC')).toBe(true)
    expect(current.has('DOC')).toBe(false)
  })

  it('reuses the index after an unrelated list attribute edit', () => {
    const { previous, current } = updateList('- [doc]: /docs', { checked: true })
    expect(previous.has('DOC')).toBe(true)
    expect(current).toBe(previous)
  })
})
