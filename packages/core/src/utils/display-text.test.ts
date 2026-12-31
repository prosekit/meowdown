import { returnTrue } from '@ocavue/utils'
import { describe, expect, it } from 'vitest'
import { Leaf, type Plot } from 'wordgard/doc'

import { resolveWikilinkAlias } from '../testing/resolve-wikilink-alias.ts'
import { getTextblockDisplayText } from '../wordgard/inline-runs.ts'
import { Heading, documentSchema } from '../wordgard/schema.ts'

describe('getTextblockDisplayText', () => {
  it('keeps plain text and drops inline syntax runs', () => {
    const heading = Heading.of(2).create([
      Leaf.text('Hello **bold** and [label](https://example.com)'),
    ])
    expect(getTextblockDisplayText(heading)).toBe('Hello bold and label')
  })

  it('replaces a wikilink with its display text, falling back to the target', () => {
    const heading = Heading.of(1).create([Leaf.text('see [[target|shown]] and [[bare]]')])
    expect(getTextblockDisplayText(heading, { resolveWikilink: resolveWikilinkAlias })).toBe(
      'see shown and bare',
    )
  })

  it('replaces an image with its alt text and math with its formula', () => {
    const heading = Heading.of(1).create([Leaf.text('![pic](a.png) equals $x+y$')])
    expect(getTextblockDisplayText(heading)).toBe('pic equals x+y')
  })

  it('replaces a file pill with its name', () => {
    const heading = Heading.of(1).create([Leaf.text('read [report.pdf](files/report.pdf)')])
    expect(getTextblockDisplayText(heading, { resolveFileLink: returnTrue })).toBe(
      'read report.pdf',
    )
  })

  it('replaces both of two adjacent identical atoms', () => {
    const heading = Heading.of(1).create([Leaf.text('[[a]][[a]]')])
    expect(getTextblockDisplayText(heading)).toBe('aa')
  })

  it('splits adjacent identical atoms after a JSON round trip', () => {
    const heading = Heading.of(1).create([Leaf.text('[[a]][[a]] and $x$')])
    const doc = documentSchema.docFromJSON(documentSchema.doc([heading]).toJSON())
    expect(getTextblockDisplayText(doc.content[0] as Plot)).toBe('aa and x')
  })
})
