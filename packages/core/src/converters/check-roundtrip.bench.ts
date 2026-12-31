import { checkRoundTrip } from '@meowdown/markdown'
import { noop } from '@ocavue/utils'
import { test, vi } from 'vitest'

import { docFromJSON, type NodeJSON } from '../extensions/doc-json.ts'

import { docToMarkdown } from './doc-to-md.ts'
import { sampleContent } from './sample-content.ts'

// Run with:  pnpm bench
//
// Latest results (chromium, M5 Max MacBook):
//   sampleMarkdown  49,800 hz    0.0172 ms mean
//   largeMarkdown      323 hz    3.1 ms mean
//
// Two markdown parses and one serialization are nearly all of that time, so
// the line comparison is the only part worth tuning here.

const largeContent: NodeJSON = {
  type: 'doc',
  content: Array.from({ length: 200 }, () => sampleContent.content ?? []).flat(),
}

// A loose list serializes tight, so the trip is never byte-identical and the
// whole text goes through the line comparison instead of the early return.
const PERTURBATION = '- a\n\n- b\n\n'

const sampleMarkdown = PERTURBATION + docToMarkdown(docFromJSON(sampleContent))
const largeMarkdown = PERTURBATION + docToMarkdown(docFromJSON(largeContent))

test('checkRoundTrip', async ({ bench }) => {
  // Vitest warns that the module runner adds overhead to each constant import.
  vi.spyOn(console, 'warn').mockImplementation(noop)
  await bench.compare(
    bench('sampleMarkdown', () => {
      checkRoundTrip(sampleMarkdown)
    }),
    bench('largeMarkdown', () => {
      checkRoundTrip(largeMarkdown)
    }),
  )
})
