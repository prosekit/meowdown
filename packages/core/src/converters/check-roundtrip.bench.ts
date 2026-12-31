import { checkRoundTrip } from '@meowdown/markdown'
import { test } from 'vitest'

import { docToMarkdown, markdownToDoc } from '../wordgard/converters.ts'

import { sampleContentMarkdown } from './sample-content.ts'

const sampleNode = markdownToDoc(sampleContentMarkdown)
const largeNode = markdownToDoc(Array.from({ length: 200 }, () => sampleContentMarkdown).join('\n'))

// A loose list serializes tight, so the trip is never byte-identical and the
// whole text goes through the line comparison instead of the early return.
const PERTURBATION = '- a\n\n- b\n\n'

const sampleMarkdown = PERTURBATION + docToMarkdown(sampleNode)
const largeMarkdown = PERTURBATION + docToMarkdown(largeNode)

test('checkRoundTrip', async ({ bench }) => {
  await bench.compare(
    bench('sampleMarkdown', () => {
      checkRoundTrip(sampleMarkdown)
    }),
    bench('largeMarkdown', () => {
      checkRoundTrip(largeMarkdown)
    }),
  )
})
