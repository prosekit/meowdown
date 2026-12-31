import { noop } from '@ocavue/utils'
import { test, vi } from 'vitest'

import { docFromJSON, type NodeJSON } from '../extensions/doc-json.ts'

import { docToMarkdown } from './doc-to-md.ts'
import { sampleContent } from './sample-content.ts'

// Run with:  pnpm bench
//
// Latest results (Node 24, single thread, M2 MacBook):
//   sampleNode  201,026 hz    0.0050 ms mean
//   largeNode     1,016 hz    0.9843 ms mean

const largeContent: NodeJSON = {
  type: 'doc',
  content: Array.from({ length: 200 }, () => sampleContent.content ?? []).flat(),
}

const sampleNode = docFromJSON(sampleContent)
const largeNode = docFromJSON(largeContent)

test('docToMarkdown', async ({ bench }) => {
  // Vitest warns that the module runner adds overhead to each constant import.
  vi.spyOn(console, 'warn').mockImplementation(noop)
  await bench.compare(
    bench('sampleNode', () => {
      docToMarkdown(sampleNode)
    }),
    bench('largeNode', () => {
      docToMarkdown(largeNode)
    }),
  )
})
