import { describe, expect, it, vi } from 'vitest'
import { Leaf, type Plot } from 'wordgard/doc'
import { GardState } from 'wordgard/state'
import { Emphasis } from 'wordgard/types'

import { findText, setupFixture, type Fixture } from './caret-fixture.ts'
import { nodes as n } from './commands-fixture.ts'
import { parseInlineRuns } from './inline-parser.ts'
import { getInlineRuns } from './inline-runs.ts'
import { flushReferences } from './inline.ts'
import { ListItem } from './schema.ts'

vi.mock('./inline-parser.ts', { spy: true })

function inlineMarks(doc: Plot.Doc, position: number) {
  const block = doc.resolve(position).textblockParent
  if (!block) return []
  const offset = position - block.start
  return getInlineRuns(block.node, undefined, doc)
    .filter((run) => run.from <= offset && offset < run.to)
    .map((run) => run.mark)
}

function marksAt(doc: Plot.Doc, position: number) {
  return inlineMarks(doc, position)
    .map((mark) => mark.name)
    .sort()
}

function getLinkHref(fixture: Fixture, label: string) {
  fixture.view.flush()
  return (
    [...fixture.view.contentDOM.querySelectorAll('a[data-md-href]')]
      .find((anchor) => anchor.textContent?.replace(/^\[/, '') === label)
      ?.getAttribute('href') ?? undefined
  )
}

function setListKind(fixture: Fixture, kind: 'bullet' | 'task') {
  fixture.view.dispatch({
    changes: { from: 0, to: 1, insert: [ListItem.of({ kind, checked: false, collapsed: false })] },
  })
}

function resetParses(fixture: Fixture) {
  fixture.view.flush()
  vi.mocked(parseInlineRuns).mockClear()
}

function parsedTexts(fixture: Fixture) {
  fixture.view.flush()
  return vi.mocked(parseInlineRuns).mock.calls.map(([text]) => text)
}
describe('inlineMarkPlugin', () => {
  it('applies mdStrong inside **bold**', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('Hello **bold** end'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'bold')
    expect(pos).toBeGreaterThan(0)
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdPack', 'mdStrong'])
    // The `**` syntax markers carry the pack, mdStrong + mdMark.
    expect(marksAt(fixture.doc, pos - 1)).toEqual(['mdMark', 'mdPack', 'mdStrong'])
  })

  it('applies mdEm inside *italic*', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('an *ital* word'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'ital')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdEm', 'mdPack'])
  })

  it('applies mdCode inside `code`', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('pre `bar` post'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'bar')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdCode', 'mdPack'])
  })

  it('applies mdHighlight inside ==text==', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('pre ==hi== post'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'hi')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdHighlight', 'mdPack'])
    // The `==` syntax markers carry the pack, mdHighlight + mdMark.
    expect(marksAt(fixture.doc, pos - 1)).toEqual(['mdHighlight', 'mdMark', 'mdPack'])
  })

  it('applies mdMath across the whole $x$', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('pre $x+y$ post'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'x+y')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdMath', 'mdPack'])
    // The single-char `$` run never has an interior position, so read the
    // marks off its text node: the pack, mdMath + mdMark.
    expect(marksAt(fixture.doc, pos - 1)).toEqual(['mdMark', 'mdMath', 'mdPack'])
  })

  it('removes mdMath when a dollar disappears', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('pre $x$ post'))
    fixture.set(doc)

    const dollar = findText(fixture.doc, '$')
    expect(dollar).toBeGreaterThan(0)
    fixture.view.dispatch({ changes: { from: dollar, to: dollar + 1 } })
    const pos = findText(fixture.doc, 'x')
    expect(marksAt(fixture.doc, pos + 1)).toEqual([])
  })

  it('keeps nested mdStrong inside ==**bold**==', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('x ==**bold**== y'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'bold')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdHighlight', 'mdPack', 'mdPack', 'mdStrong'])
  })

  it('applies mdLinkText with href attr inside [text](url)', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('see [docs](http://x.test)'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'docs')
    const linkText = inlineMarks(fixture.doc, pos + 1).find((mark) => mark.name === 'mdLinkText')
    expect(linkText).toBeTruthy()
    expect(linkText!.attrs.href).toBe('http://x.test')
  })

  it('keeps a definition label literal while autolinking its URL', () => {
    using fixture = setupFixture()
    fixture.set(n.doc(n.paragraph('[doc]: https://example.com')))

    expect(getLinkHref(fixture, 'doc')).toBeUndefined()
    expect(getLinkHref(fixture, 'https://example.com')).toBe('https://example.com')
  })

  it('applies mdLinkText with a derived href on a bare autolink', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('visit https://example.com now'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'https://example.com')
    const linkText = inlineMarks(fixture.doc, pos + 1).find((mark) => mark.name === 'mdLinkText')
    expect(linkText).toBeTruthy()
    expect(linkText!.attrs.href).toBe('https://example.com')
  })

  it('applies mdLinkText with an https href on a bare domain', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('visit google.com now'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'google.com')
    const linkText = inlineMarks(fixture.doc, pos + 1).find((mark) => mark.name === 'mdLinkText')
    expect(linkText).toBeTruthy()
    expect(linkText!.attrs.href).toBe('https://google.com')
  })

  it('leaves a bare host off the TLD list as plain text', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('open README.md now'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'README.md')
    expect(marksAt(fixture.doc, pos + 1)).toEqual([])
  })

  it('marks `*foo*` inside headings as well', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.heading({ level: 2 }, 'an *italic* title'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'italic')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdEm', 'mdPack'])
  })

  it('does NOT mark inline syntax inside code blocks', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.codeBlock({ language: '' }, '*not italic*'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'not italic')
    expect(marksAt(fixture.doc, pos + 1)).toEqual([])
  })

  it('does not infinitely recurse on its own appended transactions', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('a **b** c'))
    fixture.set(doc)

    // Waking the plugin again must NOT re-append yet another step on top.
    const before = fixture.doc
    fixture.view.dispatch({})
    expect(fixture.doc).toBe(before)
  })

  it('removes marks when the syntax characters disappear', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('pre **bold** post'))
    fixture.set(doc)

    const stars = findText(fixture.doc, '**')
    expect(stars).toBeGreaterThan(0)
    // Delete the leading "**".
    fixture.view.dispatch({ changes: { from: stars, to: stars + 2 } })
    const text = fixture.doc.textContent()
    expect(text).not.toContain('**bold**')
    const boldPos = findText(fixture.doc, 'bold')
    expect(marksAt(fixture.doc, boldPos + 1)).toEqual([])
  })

  it('caches chunks per immutable paragraph node', () => {
    using fixture = setupFixture()
    const doc = n.doc(
      n.paragraph('pre *a* one'),
      n.paragraph('pre *b* two'),
      n.paragraph('pre *c* three'),
    )
    fixture.set(doc)
    const blocks = fixture.doc.content.filter((node) => node.isPlot)
    const cached = blocks.map((block) => getInlineRuns(block))
    resetParses(fixture)
    expect(blocks).toHaveLength(3)
    for (const [index, block] of blocks.entries()) expect(getInlineRuns(block)).toBe(cached[index])
    expect(parsedTexts(fixture)).toHaveLength(0)
  })

  it('only re-parses the edited paragraph, not its siblings', () => {
    using fixture = setupFixture()
    const doc = n.doc(
      n.paragraph('untouched A'),
      n.paragraph('edit *here*'),
      n.paragraph('untouched B'),
    )
    fixture.set(doc)

    const here = findText(fixture.doc, 'here')
    resetParses(fixture)
    // Replace one character inside paragraph 2.
    fixture.view.dispatch({ changes: { from: here, to: here + 1, insert: [Leaf.text('X')] } })
    // Exactly one textblock should have been re-parsed (the edited one).
    expect(parsedTexts(fixture).length).toBe(1)
  })

  it('marks inline syntax inside a table cell paragraph', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.table(n.tableRow(n.tableCell(n.paragraph('cell *italic*')))))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'italic')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdEm', 'mdPack'])
  })

  it('applies mdTag across the whole #tag, # included', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('Hello #meow end'))
    fixture.set(doc)

    const pos = findText(fixture.doc, '#meow')
    expect(pos).toBeGreaterThan(0)
    expect(marksAt(fixture.doc, pos)).toEqual(['mdTag']) // the '#'
    expect(marksAt(fixture.doc, pos + 4)).toEqual(['mdTag']) // the 'w'
    expect(marksAt(fixture.doc, pos - 1)).toEqual([]) // the space before
  })

  it('marks tags inside headings', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.heading({ level: 2 }, 'Title #tag'))
    fixture.set(doc)

    const pos = findText(fixture.doc, '#tag')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdTag'])
  })

  it('does NOT mark #tag inside code blocks', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.codeBlock({ language: '' }, 'a #tag b'))
    fixture.set(doc)

    const pos = findText(fixture.doc, '#tag')
    expect(marksAt(fixture.doc, pos + 1)).toEqual([])
  })

  it('applies mdWikilink across the whole [[note]]', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('see [[note]] end'))
    fixture.set(doc)

    const open = findText(fixture.doc, '[[')
    const target = findText(fixture.doc, 'note')
    expect(open).toBeGreaterThan(0)
    expect(marksAt(fixture.doc, open + 1)).toEqual(['mdPack', 'mdWikilink'])
    expect(marksAt(fixture.doc, target + 1)).toEqual(['mdPack', 'mdWikilink'])
    expect(marksAt(fixture.doc, open - 1)).toEqual([]) // the space before
  })

  it('marks wikilinks inside headings', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.heading({ level: 3 }, 'Title [[note]]'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'note')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdPack', 'mdWikilink'])
  })

  it('does not mark [[note]] inside code blocks', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.codeBlock({ language: '' }, 'a [[note]] b'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'note')
    expect(marksAt(fixture.doc, pos + 1)).toEqual([])
  })

  it('removes mdWikilink when the closing ] is deleted', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('see [[note]] end'))
    fixture.set(doc)

    const pos = findText(fixture.doc, 'note')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdPack', 'mdWikilink'])
    // Delete one ']': "see [[note] end" is no longer a wikilink. Lezer parses
    // the inner `[note]` as a shortcut reference link, which meowdown renders
    // as plain text, so all marks disappear.
    const firstBracket = findText(fixture.doc, ']')
    fixture.view.dispatch({ changes: { from: firstBracket + 1, to: firstBracket + 2 } })
    const after = findText(fixture.doc, 'note')
    expect(marksAt(fixture.doc, after + 1)).toEqual([])
  })

  it('removes mdTag when text is glued in front of the #', () => {
    using fixture = setupFixture()
    const doc = n.doc(n.paragraph('a #tag b'))
    fixture.set(doc)

    const pos = findText(fixture.doc, '#tag')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdTag'])
    // Delete the space before the '#': "a#tag b" is no longer a tag.
    fixture.view.dispatch({ changes: { from: pos - 1, to: pos } })
    const glued = findText(fixture.doc, '#tag')
    expect(marksAt(fixture.doc, glued + 1)).toEqual([])
  })

  it('updates only references that use the changed definition key', () => {
    using fixture = setupFixture()
    fixture.set(
      n.doc(
        n.paragraph('[Alpha][alpha]'),
        n.paragraph('[Beta][beta]'),
        n.paragraph('[alpha]: /old-alpha'),
        n.paragraph('[beta]: /old-beta'),
      ),
    )

    resetParses(fixture)
    const destination = findText(fixture.doc, '/old-alpha')
    fixture.view.dispatch({
      changes: {
        from: destination,
        to: destination + '/old-alpha'.length,
        insert: [Leaf.text('/new-alpha')],
      },
    })
    fixture.view.dispatch({ effects: flushReferences.of(true) })

    expect(getLinkHref(fixture, 'Alpha')).toBe('/new-alpha')
    expect(getLinkHref(fixture, 'Beta')).toBe('/old-beta')
    expect(parsedTexts(fixture).sort()).toEqual(['[Alpha][alpha]', '[alpha]: /new-alpha'])
  })

  it('resolves an existing unresolved reference when its definition appears', () => {
    using fixture = setupFixture()
    fixture.set(n.doc(n.paragraph('Read [Plan][doc].'), n.paragraph('[doc] /new')))

    expect(getLinkHref(fixture, 'Plan')).toBeUndefined()

    const definition = findText(fixture.doc, '[doc] /new')
    fixture.view.dispatch({
      changes: { from: definition + '[doc]'.length, insert: [Leaf.text(':')] },
    })
    fixture.view.dispatch({ effects: flushReferences.of(true) })

    expect(getLinkHref(fixture, 'Plan')).toBe('/new')
  })

  it('removes reference marks when its definition disappears', () => {
    using fixture = setupFixture()
    fixture.set(n.doc(n.paragraph('Read [Plan][doc].'), n.paragraph('[doc]: /docs')))

    const colon = findText(fixture.doc, ':')
    fixture.view.dispatch({ changes: { from: colon, to: colon + 1 } })
    fixture.view.dispatch({ effects: flushReferences.of(true) })

    expect(getLinkHref(fixture, 'Plan')).toBeUndefined()
    expect(marksAt(fixture.doc, findText(fixture.doc, 'Plan') + 1)).toEqual([])
  })

  it('promotes the next duplicate after deleting the first definition', () => {
    using fixture = setupFixture()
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
    fixture.view.dispatch({ effects: flushReferences.of(true) })
    expect(getLinkHref(fixture, 'Plan')).toBe('/second')
  })

  it('does not invalidate dependents when a shadowed duplicate changes', () => {
    using fixture = setupFixture()
    fixture.set(
      n.doc(
        n.paragraph('[Plan][doc]'),
        n.paragraph('[doc]: /first'),
        n.paragraph('[DOC]: /second'),
      ),
    )

    resetParses(fixture)
    const destination = findText(fixture.doc, '/second')
    fixture.view.dispatch({
      changes: {
        from: destination,
        to: destination + '/second'.length,
        insert: [Leaf.text('/ignored')],
      },
    })

    expect(getLinkHref(fixture, 'Plan')).toBe('/first')
    expect(parsedTexts(fixture)).toEqual(['[DOC]: /ignored'])
  })

  it('retains a definition across an external emphasis mark', () => {
    using fixture = setupFixture({
      extensionOptions: { extensions: GardState.schemaElement.of(Emphasis) },
    })
    fixture.set(n.doc(n.paragraph('[doc]: /real'), n.paragraph('Read [Doc].')))

    const definition = findText(fixture.doc, '[doc]:')
    fixture.view.dispatch({
      changes: { from: definition, to: definition + 5, insert: [Leaf.text('[doc]', [Emphasis])] },
    })
    expect(getLinkHref(fixture, 'Doc')).toBe('/real')
  })

  it('marks an edit that a later step in the same transaction shifts', () => {
    using fixture = setupFixture()
    fixture.set(n.doc(n.paragraph('start'), n.paragraph('end')))

    const end = findText(fixture.doc, 'end')
    const tr = {
      changes: [
        { from: 1, insert: [Leaf.text('x'.repeat(50))] },
        { from: end, insert: [Leaf.text('**bold** ')] },
      ],
    }
    fixture.view.dispatch(tr)

    const pos = findText(fixture.doc, 'bold')
    expect(marksAt(fixture.doc, pos + 1)).toEqual(['mdPack', 'mdStrong'])
  })

  it('discovers a definition after a transaction changes its list kind', () => {
    using fixture = setupFixture()
    fixture.set(
      n.doc(n.list({ kind: 'task' }, n.paragraph('[doc]: /new')), n.paragraph('Read [Doc].')),
    )

    setListKind(fixture, 'bullet')
    fixture.view.dispatch({ effects: flushReferences.of(true) })
    expect(getLinkHref(fixture, 'Doc')).toBe('/new')
  })

  it('does not reparse unchanged definitions on an unrelated edit', () => {
    using fixture = setupFixture()
    const ordinary = Array.from({ length: 1_000 }, (_, index) => n.paragraph(`line ${index}`))
    fixture.set(n.doc(n.paragraph('[doc]: /docs'), ...ordinary))

    resetParses(fixture)
    const last = findText(fixture.doc, 'line 999')
    fixture.view.dispatch({ changes: { from: last, to: last + 1, insert: [Leaf.text('X')] } })

    expect(parsedTexts(fixture).length).toBe(1)
  })

  it('does no inline parsing for a selection-only transaction', () => {
    using fixture = setupFixture()
    fixture.set(n.doc(n.paragraph('first'), n.paragraph('second')))

    resetParses(fixture)
    fixture.view.dispatch({ selection: { anchor: 2 } })
    expect(parsedTexts(fixture)).toEqual([])
  })

  it('invalidates cached definition context when a list kind changes', () => {
    using fixture = setupFixture()
    fixture.set(
      n.doc(n.list({ kind: 'bullet' }, n.paragraph('[doc]: /docs')), n.paragraph('Read [Doc].')),
    )
    expect(getLinkHref(fixture, 'Doc')).toBe('/docs')

    setListKind(fixture, 'task')
    fixture.view.dispatch({ effects: flushReferences.of(true) })
    expect(getLinkHref(fixture, 'Doc')).toBeUndefined()

    setListKind(fixture, 'bullet')
    fixture.view.dispatch({ effects: flushReferences.of(true) })
    expect(getLinkHref(fixture, 'Doc')).toBe('/docs')
  })
})
