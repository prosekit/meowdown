import { test } from 'vitest'

import { parseInlineRuns } from '../wordgard/inline-parser.ts'

const plainParagraph = 'A plain paragraph with no markdown inline syntax in sight.'

const mixedParagraph =
  'Here is a paragraph with *italic*, **bold**, ~~strike~~, ' +
  '`code`, and a [link](https://example.test) plus some plain text ' +
  'in the middle just to add length and texture.'

const longParagraph = (mixedParagraph + ' ').repeat(50)

test('inlineTextToMarkChunks', async ({ bench }) => {
  await bench.compare(
    bench('plain', () => {
      parseInlineRuns(plainParagraph)
    }),
    bench('mixed', () => {
      parseInlineRuns(mixedParagraph)
    }),
    bench('long', () => {
      parseInlineRuns(longParagraph)
    }),
  )
})
