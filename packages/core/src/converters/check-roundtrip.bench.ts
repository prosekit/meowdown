import { checkRoundTrip } from '@meowdown/markdown'
import { test } from 'vitest'
import type { Node, Plot } from 'wordgard/doc'

import { createEditor } from '../editor.ts'
import { defineEditorExtension } from '../extensions/extension.ts'

import { docToMarkdown } from './pm-to-md.ts'
import { sampleContent } from './sample-content.ts'

// Run with:  pnpm bench
//
// Latest results (chromium, M5 Max MacBook):
//   sampleMarkdown  49,800 hz    0.0172 ms mean
//   largeMarkdown      323 hz    3.1 ms mean
//
// Two markdown parses and one serialization are nearly all of that time, so
// the line comparison is the only part worth tuning here.

const editor = createEditor({ extension: defineEditorExtension() })

const sample = sampleContent as { content?: Node.JSON[] }
const largeContent: Node.JSON = {
  type: 'Doc',
  content: Array.from({ length: 200 }, () => sample.content ?? []).flat(),
}

// A loose list serializes tight, so the trip is never byte-identical and the
// whole text goes through the line comparison instead of the early return.
const PERTURBATION = '- a\n\n- b\n\n'

const sampleMarkdown =
  PERTURBATION + docToMarkdown(editor.schema.nodeFromJSON(sampleContent) as Plot.Doc)
const largeMarkdown =
  PERTURBATION + docToMarkdown(editor.schema.nodeFromJSON(largeContent) as Plot.Doc)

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
