import { createHighlighter } from '@pierre/highlights/core'
import { langs } from '@pierre/highlights/langs'
import { describe, expect, it } from 'vitest'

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
