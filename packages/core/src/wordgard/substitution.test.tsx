import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Leaf, type Node } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'

import { defineBlocks } from './blocks.ts'
import { codeEditing } from './code.ts'
import { schema, documentSchema, Paragraph, CodeBlock, HorizontalRule } from './schema.ts'
import { defineSubstitution } from './substitution.ts'

const builders = {
  doc: (...nodes: Node[]) => documentSchema.doc(nodes),
  paragraph: (text = '') => Paragraph.create(text ? [Leaf.text(text)] : []),
}

function setup(text = '', anchor = 1, code = false) {
  const doc = builders.doc(code ? CodeBlock.create() : builders.paragraph(text))
  const editor = Wordgard.create({
    parent: document.body,
    doc,
    selection: { anchor },
    config: [schema, defineSubstitution({ substitution: true }), defineBlocks(), codeEditing],
  })
  editor.focus()
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

const REPLACEMENTS = [
  { input: '<-', output: '←' },
  { input: '->', output: '→' },
  { input: '(c)', output: '©' },
  { input: '(r)', output: '®' },
  { input: '1/2', output: '½' },
  { input: '+/-', output: '±' },
  { input: '!=', output: '≠' },
  { input: '<<', output: '«' },
  { input: '>>', output: '»' },
  { input: '--', output: '\u{2014}' },
] as const

describe('substitutions', () => {
  it.each(REPLACEMENTS)(
    'replaces `$input` only after Space is typed',
    async ({ input, output }) => {
      using fixture = setup('before after', 8)

      await userEvent.keyboard(input)
      expect(fixture.editor.state.doc.textContent()).toBe(`before ${input}after`)

      await userEvent.keyboard(' ')
      expect(fixture.editor.state.doc.textContent()).toBe(`before ${output} after`)
    },
  )

  it.each(REPLACEMENTS)(
    'replaces `$input` before Enter splits the paragraph',
    async ({ input, output }) => {
      using fixture = setup('before after', 8)

      await userEvent.keyboard(`${input}{Enter}`)

      const expected = builders.doc(
        builders.paragraph(`before ${output}`),
        builders.paragraph('after'),
      )
      expect(fixture.editor.state.doc.eq(expected)).toBe(true)
    },
  )

  it.each(REPLACEMENTS)(
    'restores `$input` on an immediate Backspace',
    async ({ input, output }) => {
      using fixture = setup('before after', 8)

      await userEvent.keyboard(`${input} `)
      expect(fixture.editor.state.doc.textContent()).toBe(`before ${output} after`)

      await userEvent.keyboard('{Backspace}')
      expect(fixture.editor.state.doc.textContent()).toBe(`before ${input} after`)
    },
  )

  it('uses normal Backspace behavior after more text is typed', async () => {
    using fixture = setup()

    await userEvent.keyboard('(c) x{Backspace}')
    expect(fixture.editor.state.doc.textContent()).toBe('© ')
  })

  it.each([
    { trigger: 'Space', keys: '(c) ', expected: '(c) ' },
    { trigger: 'Enter', keys: '(c){Enter}', expected: '(c)\n' },
  ])('does not replace `(c)` before $trigger inside a code block', async ({ keys, expected }) => {
    using fixture = setup('', 1, true)

    await userEvent.keyboard(keys)
    expect(fixture.editor.state.doc.textContent()).toBe(expected)
  })

  it.each([
    { trigger: 'Space', keys: ' ' },
    { trigger: 'Enter', keys: '{Enter}' },
  ])('does not replace `(c)` before $trigger inside inline code', async ({ keys }) => {
    using fixture = setup('`(c)`', 5)

    await userEvent.keyboard(keys)
    expect(fixture.editor.state.doc.textContent()).toContain('(c)')
    expect(fixture.editor.state.doc.textContent()).not.toContain('©')
  })

  it('uses the matching suffix in `->>`', async () => {
    using fixture = setup()

    await userEvent.keyboard('->> ')
    expect(fixture.editor.state.doc.textContent()).toBe('-» ')
  })

  it.each([
    {
      trigger: 'Space',
      keys: '<!-- x --> ',
      expected: (n: typeof builders) => n.doc(n.paragraph('<!-- x --> ')),
    },
    {
      trigger: 'Enter',
      keys: '<!-- x -->{Enter}',
      expected: (n: typeof builders) => {
        return n.doc(n.paragraph('<!-- x -->'), n.paragraph())
      },
    },
  ])('preserves HTML comment delimiters before $trigger', async ({ keys, expected }) => {
    using fixture = setup()

    await userEvent.keyboard(keys)
    expect(fixture.editor.state.doc.eq(expected(builders))).toBe(true)
  })

  it.each([
    {
      trigger: 'Space',
      keys: ' ',
      expected: (n: typeof builders) => n.doc(n.paragraph('--- ')),
    },
    {
      trigger: 'Enter',
      keys: '{Enter}',
      expected: (n: typeof builders) => {
        return n.doc(n.paragraph('---'), n.paragraph())
      },
    },
  ])('preserves a thematic-break marker before $trigger', async ({ keys, expected }) => {
    using fixture = setup('---', 4)

    await userEvent.keyboard(keys)
    expect(fixture.editor.state.doc.eq(expected(builders))).toBe(true)
  })

  it('keeps the horizontal-rule input rule working', async () => {
    using fixture = setup()

    await userEvent.keyboard('---')
    expect(fixture.editor.state.doc.eq(builders.doc(HorizontalRule, builders.paragraph()))).toBe(
      true,
    )
  })

  it('replaces the final dash pair after nonempty text', async () => {
    using fixture = setup('x', 2)

    await userEvent.keyboard('--- ')
    expect(fixture.editor.state.doc.textContent()).toBe('x-\u{2014} ')
  })

  it('undoes only the latest replacement', async () => {
    using fixture = setup()

    await userEvent.keyboard('<- -> ')
    expect(fixture.editor.state.doc.textContent()).toBe('← → ')

    await userEvent.keyboard('{Backspace}')
    expect(fixture.editor.state.doc.textContent()).toBe('← -> ')
  })
})
