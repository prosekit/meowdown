import { describe, expect, it } from 'vitest'

import { createHighlighter, langs } from '../import-chunks/pierre-highlights-chunk.ts'

import { codeBlockLanguages, resolveCodeBlockLanguage } from './code-block-languages.ts'

describe('codeBlockLanguages', () => {
  it('lists only languages that the highlighter supports', async () => {
    const highlighter = await createHighlighter({ langs, themes: [] })
    const loaded = highlighter.getLoadedLanguages()
    const unsupported = codeBlockLanguages.filter(
      ({ value }) => value && !loaded.includes(resolveCodeBlockLanguage(value)),
    )
    expect(unsupported).toEqual([])
  })
})
