import { test } from 'vitest'
import type { Node, Plot } from 'wordgard/doc'

import { createEditor } from '../editor.ts'
import { defineEditorExtension } from '../extensions/extension.ts'

import { docToMarkdown } from './pm-to-md.ts'
import { sampleContent } from './sample-content.ts'

// Run with:  pnpm bench
//
// Latest results (Node 24, single thread, M2 MacBook):
//   sampleNode  201,026 hz    0.0050 ms mean
//   largeNode     1,016 hz    0.9843 ms mean

const editor = createEditor({ extension: defineEditorExtension() })

const sample = sampleContent as { content?: Node.JSON[] }
const largeContent: Node.JSON = {
  type: 'Doc',
  content: Array.from({ length: 200 }, () => sample.content ?? []).flat(),
}

const sampleNode = editor.schema.nodeFromJSON(sampleContent) as Plot.Doc
const largeNode = editor.schema.nodeFromJSON(largeContent) as Plot.Doc

test('docToMarkdown', async ({ bench }) => {
  await bench.compare(
    bench('sampleNode', () => {
      docToMarkdown(sampleNode)
    }),
    bench('largeNode', () => {
      docToMarkdown(largeNode)
    }),
  )
})
