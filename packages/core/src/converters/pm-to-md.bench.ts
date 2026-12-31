import { test } from 'vitest'

import { docToMarkdown, markdownToDoc } from '../wordgard/converters.ts'

import { sampleContentMarkdown } from './sample-content.ts'

const sampleNode = markdownToDoc(sampleContentMarkdown)
const largeNode = markdownToDoc(Array.from({ length: 200 }, () => sampleContentMarkdown).join('\n'))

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
