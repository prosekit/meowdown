import { describe, expect, it, vi } from 'vitest'
import { Leaf } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'

import { mountEditor, markdownToDoc } from '../wordgard.ts'
import { parseInlineRuns } from '../wordgard/inline-parser.ts'
import { flushReferences } from '../wordgard/inline.ts'

vi.mock('../wordgard/inline-parser.ts', { spy: true })

function setupCitingDoc(count: number, initialMarkdown?: string) {
  const citations = Array.from(
    { length: count },
    (_, i) => `Cited ${i} points at [alpha] mid-sentence.`,
  )
  const flushes = vi.fn()
  const handle = mountEditor(document.body, {
    initialMarkdown: initialMarkdown ?? [...citations, '[alpha]: https://a.test'].join('\n\n'),
    extensions: Wordgard.transactionListener.of((transactions) => {
      for (const tr of transactions)
        if (tr.effects.some((effect) => effect.is(flushReferences))) flushes()
    }),
  })
  const editor = handle.getEditor()
  function href(label = 'alpha') {
    editor.flush()
    return (
      Array.from(editor.dom.querySelectorAll<HTMLAnchorElement>('a[data-md-href]'))
        .find((node) => node.textContent?.replace(/^\[/, '') === label)
        ?.getAttribute('href') ?? undefined
    )
  }
  function append(url: string, text: string) {
    let position = -1
    editor.state.doc.iterate((node, pos) => {
      if (!node.isPlot || !node.isTextblock) return
      const content = node.textContent()
      if (content.endsWith(url)) position = pos + 1 + content.length
      return false
    })
    if (position < 0) throw new Error('No URL ending in ' + url)
    editor.dispatch({ changes: { from: position, insert: [Leaf.text(text)] } })
  }
  return {
    editor,
    href,
    append,
    flushes,
    flush: () => editor.dispatch({ effects: flushReferences.of(true) }),
    [Symbol.dispose]: handle.destroy,
  }
}

describe('deferred reference restyle', () => {
  it('resolves references synchronously on mount', () => {
    using fixture = setupCitingDoc(1)
    expect(fixture.href()).toBe('https://a.test')
  })
  it('keeps the previous href until the debounce flushes', async () => {
    using fixture = setupCitingDoc(1)
    fixture.append('https://a.test', 'x')
    expect(fixture.href()).toBe('https://a.test')
    await vi.waitFor(() => expect(fixture.href()).toBe('https://a.testx'))
  })
  it('coalesces a definition-edit burst into one dependent pass', async () => {
    using fixture = setupCitingDoc(5)
    vi.mocked(parseInlineRuns).mockClear()
    for (let index = 0; index < 10; index++)
      fixture.append('https://a.test' + 'x'.repeat(index), 'x')
    await vi.waitFor(() => expect(fixture.href()).toBe('https://a.test' + 'x'.repeat(10)))
    expect(fixture.flushes).toHaveBeenCalledTimes(1)
    expect(vi.mocked(parseInlineRuns).mock.calls.length).toBeLessThanOrEqual(17)
  })
  it('flushes deterministically through the test helper', () => {
    using fixture = setupCitingDoc(1)
    fixture.append('https://a.test', 'x')
    fixture.flush()
    expect(fixture.href()).toBe('https://a.testx')
  })
  it('coalesces changed keys from multiple definitions', () => {
    using fixture = setupCitingDoc(
      0,
      '[Alpha][alpha] and [Beta][beta]\n\n[alpha]: /alpha\n\n[beta]: /beta',
    )
    fixture.append('/alpha', '-new')
    fixture.append('/beta', '-new')
    expect(fixture.href('Alpha')).toBe('/alpha')
    expect(fixture.href('Beta')).toBe('/beta')
    fixture.flush()
    expect(fixture.href('Alpha')).toBe('/alpha-new')
    expect(fixture.href('Beta')).toBe('/beta-new')
  })
  it('defers references when a container definition appears', async () => {
    using fixture = setupCitingDoc(0, 'Read [alpha] here.')
    const { editor } = fixture
    editor.dispatch({
      changes: {
        from: editor.state.doc.length,
        insert: markdownToDoc('> [alpha]: https://late.test').content,
      },
    })
    expect(fixture.href()).toBeUndefined()
    await vi.waitFor(() => expect(fixture.href()).toBe('https://late.test'))
  })
})
