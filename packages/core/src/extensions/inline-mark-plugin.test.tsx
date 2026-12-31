import { returnTrue } from '@ocavue/utils'
import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { GardState } from 'wordgard/state'

import { findText } from '../testing/find-text.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'
import { marksAt } from '../testing/marks-at.ts'
import { replaceText } from '../testing/replace-text.ts'

import { getNodeBuilders, normalizeListAttrs, textToLeaves } from './builders.ts'
import type { EditorConfig } from './editor-config-types.ts'
import { updateEditorConfig } from './editor-config.ts'
import { flushPendingRestyle, getCacheStats, resetCacheStats } from './inline-mark-plugin.ts'
import { findMark, getMarksAfter } from './inline-query.ts'
import { getRevealedRanges } from './mark-mode.ts'
import { List } from './schema.ts'

function getLinkHref(state: GardState, label: string): string | undefined {
  const position = findText(state.doc, label)
  const link = findMark(getMarksAfter(state, position), 'mdLinkText')
  return typeof link?.attrs.href === 'string' ? link.attrs.href : undefined
}

function setFirstListKind(fixture: Fixture, kind: 'bullet' | 'task'): void {
  fixture.view.dispatch({
    changes: { from: 0, to: 1, insert: [List.of(normalizeListAttrs({ kind }))] },
  })
}

describe('inlineMarkPlugin', () => {
  it('applies mdStrong inside **bold**', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('Hello **bold** end'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'bold')
    expect(pos).toBeGreaterThan(0)
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdPack', 'mdStrong'])
    // The `**` syntax markers carry the pack, mdStrong + mdMark.
    expect(marksAt(fixture.state, pos - 1)).toEqual(['mdMark', 'mdPack', 'mdStrong'])
  })

  it('applies mdEm inside *italic*', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('an *ital* word'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'ital')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdEm', 'mdPack'])
  })

  it('applies mdCode inside `code`', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('pre `bar` post'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'bar')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdCode', 'mdPack'])
  })

  it('applies mdHighlight inside ==text==', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('pre ==hi== post'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'hi')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdHighlight', 'mdPack'])
    // The `==` syntax markers carry the pack, mdHighlight + mdMark.
    expect(marksAt(fixture.state, pos - 1)).toEqual(['mdHighlight', 'mdMark', 'mdPack'])
  })

  it('applies mdMath across the whole $x$', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('pre $x+y$ post'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'x+y')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdMath', 'mdPack'])
    // The `$` markers carry the pack, mdMath + mdMark.
    expect(marksAt(fixture.state, pos)).toEqual(['mdMark', 'mdMath', 'mdPack'])
  })

  it('removes mdMath when a dollar disappears', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('pre $x$ post'))
    fixture.set(doc)

    const dollar = findText(fixture.doc, '$')
    expect(dollar).toBeGreaterThan(0)
    fixture.view.dispatch({ changes: { from: dollar, to: dollar + 1 } })
    const pos = findText(fixture.doc, 'x')
    expect(marksAt(fixture.state, pos + 1)).toEqual([])
  })

  it('keeps nested mdStrong inside ==**bold**==', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('x ==**bold**== y'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'bold')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdHighlight', 'mdPack', 'mdPack', 'mdStrong'])
  })

  it('applies mdLinkText with href attr inside [text](url)', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('see [docs](http://x.test)'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'docs')
    expect(findMark(getMarksAfter(fixture.state, pos), 'mdLinkText')?.attrs.href).toBe(
      'http://x.test',
    )
  })

  it('keeps a definition label literal while autolinking its URL', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[doc]: https://example.com')))

    expect(getLinkHref(fixture.state, 'doc')).toBeUndefined()
    expect(getLinkHref(fixture.state, 'https://example.com')).toBe('https://example.com')
  })

  it('applies mdLinkText with a derived href on a bare autolink', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('visit https://example.com now'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'https://example.com')
    expect(findMark(getMarksAfter(fixture.state, pos), 'mdLinkText')?.attrs.href).toBe(
      'https://example.com',
    )
  })

  it('applies mdLinkText with an https href on a bare domain', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('visit google.com now'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'google.com')
    expect(findMark(getMarksAfter(fixture.state, pos), 'mdLinkText')?.attrs.href).toBe(
      'https://google.com',
    )
  })

  it('leaves a bare host off the TLD list as plain text', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('open README.md now'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'README.md')
    expect(marksAt(fixture.state, pos + 1)).toEqual([])
  })

  it('marks `*foo*` inside headings as well', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.heading({ level: 2 }, 'an *italic* title'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'italic')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdEm', 'mdPack'])
  })

  it('does NOT mark inline syntax inside code blocks', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.codeBlock({ language: '' }, '*not italic*'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'not italic')
    expect(marksAt(fixture.state, pos + 1)).toEqual([])
  })

  it('keeps the document unchanged on an empty transaction', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('a **b** c'))
    fixture.set(doc)

    const before = fixture.doc
    fixture.view.dispatch({})
    expect(fixture.doc).toBe(before)
  })

  it('removes marks when the syntax characters disappear', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('pre **bold** post'))
    fixture.set(doc)

    const stars = findText(fixture.doc, '**')
    expect(stars).toBeGreaterThan(0)
    // Delete the leading "**".
    fixture.view.dispatch({ changes: { from: stars, to: stars + 2 } })
    const text = fixture.doc.textContent()
    expect(text).not.toContain('**bold**')
    const boldPos = findText(fixture.doc, 'bold')
    expect(marksAt(fixture.state, boldPos + 1)).toEqual([])
  })

  it('caches chunks per immutable paragraph node', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(
      n.paragraph('pre *a* one'),
      n.paragraph('pre *b* two'),
      n.paragraph('pre *c* three'),
    )
    fixture.set(doc)
    resetCacheStats()
    // Same node instances: every textblock cache-hits.
    for (const label of ['*a*', '*b*', '*c*']) {
      expect(marksAt(fixture.state, findText(fixture.doc, label) + 1)).toContain('mdEm')
    }
    const stats = getCacheStats()
    expect(stats.hits).toBeGreaterThanOrEqual(3)
    expect(stats.parses).toBe(0)
  })

  it('only re-parses the edited paragraph, not its siblings', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(
      n.paragraph('untouched A'),
      n.paragraph('edit *here*'),
      n.paragraph('untouched B'),
    )
    fixture.set(doc)

    resetCacheStats()
    // Replace one character inside paragraph 2.
    replaceText(fixture.view, 'here', 'Xere')
    const stats = getCacheStats()
    // Exactly one textblock should have been re-parsed (the edited one).
    expect(stats.parses).toBe(1)
  })

  it('marks inline syntax inside a table cell paragraph', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.table(n.tableRow(n.tableCell(n.paragraph('cell *italic*')))))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'italic')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdEm', 'mdPack'])
  })

  it('applies mdTag across the whole #tag, # included', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('Hello #meow end'))
    fixture.set(doc)

    const pos = findText(fixture.doc, '#meow')
    expect(pos).toBeGreaterThan(0)
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdTag']) // the '#'
    expect(marksAt(fixture.state, pos + 5)).toEqual(['mdTag']) // the 'w'
    expect(marksAt(fixture.state, pos)).toEqual([]) // the space before
  })

  it('marks tags inside headings', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.heading({ level: 2 }, 'Title #tag'))
    fixture.set(doc)

    const pos = findText(fixture.doc, '#tag')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdTag'])
  })

  it('does NOT mark #tag inside code blocks', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.codeBlock({ language: '' }, 'a #tag b'))
    fixture.set(doc)

    const pos = findText(fixture.doc, '#tag')
    expect(marksAt(fixture.state, pos + 1)).toEqual([])
  })

  it('applies mdWikilink across the whole [[note]]', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('see [[note]] end'))
    fixture.set(doc)

    const open = findText(fixture.doc, '[[')
    const target = findText(fixture.doc, 'note')
    expect(open).toBeGreaterThan(0)
    expect(marksAt(fixture.state, open + 1)).toEqual(['mdPack', 'mdWikilink'])
    expect(marksAt(fixture.state, target + 1)).toEqual(['mdPack', 'mdWikilink'])
    expect(marksAt(fixture.state, open)).toEqual([]) // the space before
  })

  it('marks wikilinks inside headings', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.heading({ level: 3 }, 'Title [[note]]'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'note')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdPack', 'mdWikilink'])
  })

  it('does not mark [[note]] inside code blocks', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.codeBlock({ language: '' }, 'a [[note]] b'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'note')
    expect(marksAt(fixture.state, pos + 1)).toEqual([])
  })

  it('removes mdWikilink when the closing ] is deleted', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('see [[note]] end'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'note')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdPack', 'mdWikilink'])
    // Delete one ']': "see [[note] end" is no longer a wikilink. Lezer parses
    // the inner `[note]` as a shortcut reference link, which meowdown renders
    // as plain text, so all marks disappear.
    const firstBracket = findText(fixture.doc, ']')
    fixture.view.dispatch({ changes: { from: firstBracket + 1, to: firstBracket + 2 } })
    const after = findText(fixture.doc, 'note')
    expect(marksAt(fixture.state, after + 1)).toEqual([])
  })

  it('removes mdTag when text is glued in front of the #', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.paragraph('a #tag b'))
    fixture.set(doc)

    const pos = findText(fixture.doc, '#tag')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdTag'])
    // Delete the space before the '#': "a#tag b" is no longer a tag.
    fixture.view.dispatch({ changes: { from: pos - 1, to: pos } })
    const glued = findText(fixture.doc, '#tag')
    expect(marksAt(fixture.state, glued + 1)).toEqual([])
  })

  it('updates only references that use the changed definition key', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.paragraph('[Alpha][alpha]'),
        n.paragraph('[Beta][beta]'),
        n.paragraph('[alpha]: /old-alpha'),
        n.paragraph('[beta]: /old-beta'),
      ),
    )

    resetCacheStats()
    replaceText(fixture.view, '/old-alpha', '/new-alpha')
    flushPendingRestyle(fixture.view)

    expect(getLinkHref(fixture.state, 'Alpha')).toBe('/new-alpha')
    expect(getLinkHref(fixture.state, 'Beta')).toBe('/old-beta')
    expect(getCacheStats().parses).toBe(2)
  })

  it('resolves an existing unresolved reference when its definition appears', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('Read [Plan][doc].'), n.paragraph('[doc] /new')))

    expect(getLinkHref(fixture.state, 'Plan')).toBeUndefined()

    replaceText(fixture.view, '[doc] /new', '[doc]: /new')
    flushPendingRestyle(fixture.view)

    expect(getLinkHref(fixture.state, 'Plan')).toBe('/new')
  })

  it('removes reference marks when its definition disappears', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('Read [Plan][doc].'), n.paragraph('[doc]: /docs')))

    const colon = findText(fixture.doc, ':')
    fixture.view.dispatch({ changes: { from: colon, to: colon + 1 } })
    flushPendingRestyle(fixture.view)

    expect(getLinkHref(fixture.state, 'Plan')).toBeUndefined()
    expect(marksAt(fixture.state, findText(fixture.doc, 'Plan') + 1)).toEqual([])
  })

  it('promotes the next duplicate after deleting the first definition', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.paragraph('[Plan][doc]'),
        n.paragraph('[doc]: /first'),
        n.paragraph('[DOC]: /second'),
      ),
    )

    const from = fixture.doc.content[0].length
    const to = from + fixture.doc.content[1].length
    fixture.view.dispatch({ changes: { from: from, to: to } })
    flushPendingRestyle(fixture.view)
    expect(getLinkHref(fixture.state, 'Plan')).toBe('/second')
  })

  it('does not invalidate dependents when a shadowed duplicate changes', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.paragraph('[Plan][doc]'),
        n.paragraph('[doc]: /first'),
        n.paragraph('[DOC]: /second'),
      ),
    )

    resetCacheStats()
    replaceText(fixture.view, '/second', '/ignored')

    expect(getLinkHref(fixture.state, 'Plan')).toBe('/first')
    expect(getCacheStats().parses).toBe(1)
  })

  it('marks an edit that another change in the same transaction shifts', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('start'), n.paragraph('end')))

    const end = findText(fixture.doc, 'end')
    fixture.view.dispatch({
      changes: [
        { from: 1, insert: textToLeaves('x'.repeat(50)) },
        { from: end, insert: textToLeaves('**bold** ') },
      ],
    })

    const pos = findText(fixture.doc, 'bold')
    expect(marksAt(fixture.state, pos + 1)).toEqual(['mdPack', 'mdStrong'])
  })

  it('discovers a definition after its list kind changes', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.list({ kind: 'task' }, n.paragraph('[doc]: /new')), n.paragraph('Read [Doc].')),
    )

    setFirstListKind(fixture, 'bullet')
    flushPendingRestyle(fixture.view)
    expect(getLinkHref(fixture.state, 'Doc')).toBe('/new')
  })

  it('does not reparse unchanged definitions on an unrelated edit', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const ordinary = Array.from({ length: 1_000 }, (_, index) => n.paragraph(`line ${index}`))
    fixture.set(n.doc(n.paragraph('[doc]: /docs'), ...ordinary))

    resetCacheStats()
    replaceText(fixture.view, 'line 999', 'Xine 999')

    expect(getCacheStats().parses).toBe(1)
  })

  it('does no inline parsing for a selection-only transaction', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('first'), n.paragraph('second')))

    resetCacheStats()
    fixture.view.dispatch({ selection: { anchor: 2 } })
    expect(getCacheStats().parses).toBe(0)
  })

  it('invalidates cached definition context when a list kind changes', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.list({ kind: 'bullet' }, n.paragraph('[doc]: /docs')), n.paragraph('Read [Doc].')),
    )
    expect(getLinkHref(fixture.state, 'Doc')).toBe('/docs')

    setFirstListKind(fixture, 'task')
    flushPendingRestyle(fixture.view)
    expect(getLinkHref(fixture.state, 'Doc')).toBeUndefined()

    setFirstListKind(fixture, 'bullet')
    flushPendingRestyle(fixture.view)
    expect(getLinkHref(fixture.state, 'Doc')).toBe('/docs')
  })

  it('drops a definition that becomes the text of a task', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'task' }, n.paragraph('task'), n.paragraph('[doc]: /docs')),
        n.paragraph('Read [Doc].'),
      ),
    )
    expect(getLinkHref(fixture.state, 'Doc')).toBe('/docs')

    fixture.view.dispatch({ changes: { from: 1, to: 7 } })
    flushPendingRestyle(fixture.view)
    expect(getLinkHref(fixture.state, 'Doc')).toBeUndefined()
  })

  it('reads the marks of a state without the editor extension', () => {
    const n = getNodeBuilders()
    const state = GardState.create({
      doc: n.doc(n.paragraph('Read [Doc] in **bold**'), n.paragraph('[doc]: /docs')),
    })

    expect(getLinkHref(state, 'Doc')).toBe('/docs')
    expect(marksAt(state, findText(state.doc, 'bold') + 1)).toEqual(['mdPack', 'mdStrong'])
  })
})

// The original restyled existing content only after its paragraph changed, and
// `referenceDefinitions` after a debounce.
describe('configuration changes', () => {
  const openingBracket = page.locate('.ProseMirror').getByText('[', { exact: true })
  const referenceDefinitions = new Map([['DOC', { key: 'DOC', href: '/docs', title: '' }]])

  function setup(text: string, options?: EditorConfig): Fixture {
    const fixture = setupFixture({ extensionOptions: options })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph(text)))
    return fixture
  }

  it('restyles existing links when `resolveFileLink` changes', () => {
    using fixture = setup('[a.pdf](a.pdf)')
    expect(marksAt(fixture.state, 3)).toContain('mdLinkText')

    updateEditorConfig(fixture.editor, { resolveFileLink: returnTrue })
    expect(marksAt(fixture.state, 3)).toContain('mdFile')
    expect(marksAt(fixture.state, 3)).not.toContain('mdLinkText')
  })

  it('restyles existing wikilinks when `resolveWikilink` changes', () => {
    using fixture = setup('[[note]]')
    const getDisplay = () => findMark(getMarksAfter(fixture.state, 3), 'mdWikilink')?.attrs.display
    expect(getDisplay()).toBe('')

    updateEditorConfig(fixture.editor, { resolveWikilink: () => ({ display: 'Title' }) })
    expect(getDisplay()).toBe('Title')
  })

  it('restyles existing embeds when `resolveWikiEmbed` changes', () => {
    using fixture = setup('![[cat.png]]')
    expect(marksAt(fixture.state, 5)).not.toContain('mdImage')

    updateEditorConfig(fixture.editor, {
      resolveWikiEmbed: ({ target }) => ({ kind: 'image', src: target }),
    })
    expect(marksAt(fixture.state, 5)).toContain('mdImage')
  })

  it('restyles existing references when `referenceDefinitions` changes', () => {
    using fixture = setup('Read [doc].')
    expect(getLinkHref(fixture.state, 'doc')).toBeUndefined()

    updateEditorConfig(fixture.editor, {
      referenceDefinitions,
    })
    expect(getLinkHref(fixture.state, 'doc')).toBe('/docs')
  })

  it('hides the syntax of a unit that a configuration change creates', async () => {
    using fixture = setup('Re<a>ad [doc].', { markMode: 'focus' })
    updateEditorConfig(fixture.editor, { referenceDefinitions })
    await expect.element(openingBracket).toBeInTheDocument()
    expect(getComputedStyle(openingBracket.element()).fontSize).toBe('0px')
  })

  it('reveals a unit that a configuration change creates around the caret', async () => {
    using fixture = setup('Read [d<a>oc].', { markMode: 'focus' })
    expect(getRevealedRanges(fixture.state)).toEqual([])

    updateEditorConfig(fixture.editor, {
      referenceDefinitions,
    })
    expect(getRevealedRanges(fixture.state)).toEqual([{ from: 6, to: 11 }])
    await expect.element(openingBracket).toBeInTheDocument()
    expect(getComputedStyle(openingBracket.element()).fontSize).not.toBe('0px')
  })
})
