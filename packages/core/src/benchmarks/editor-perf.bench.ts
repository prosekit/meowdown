import { test } from 'vitest'
import { Leaf, type Node, type Plot } from 'wordgard/doc'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { sampleContent } from '../converters/sample-content.ts'
import { createEditor } from '../editor.ts'
import { defineEditorExtension } from '../extensions/extension.ts'
import { isTextLeaf } from '../schema/index.ts'

// Run with:
//   pnpm exec vitest bench packages/core/src/benchmarks/editor-perf.bench.ts --run

const baseEditor = createEditor({ extension: defineEditorExtension() })

function repeatContent(multiplier: number): Node.JSON {
  const sample = sampleContent as { content?: Node.JSON[] }
  return {
    type: 'Doc',
    content: Array.from({ length: multiplier }, () => sample.content ?? []).flat(),
  }
}

const smallMarkdown = docToMarkdown(baseEditor.schema.nodeFromJSON(sampleContent) as Plot.Doc)
const mediumMarkdown = docToMarkdown(baseEditor.schema.nodeFromJSON(repeatContent(50)) as Plot.Doc)
const largeMarkdown = docToMarkdown(baseEditor.schema.nodeFromJSON(repeatContent(200)) as Plot.Doc)

function createTypingScenario(markdown: string) {
  const editor = createEditor({ extension: defineEditorExtension() })
  const doc = markdownToDoc(markdown, { schema: editor.schema })
  editor.setContent(doc)
  // Find the first text position so every keystroke mutates an inline text node.
  let position = 1
  editor.state.doc.iterate((node, pos) => {
    if (position > 1) return false
    if (isTextLeaf(node) && node.param.length > 0) {
      position = pos
      return false
    }
    return true
  })
  return { editor, position, nextChar: 'a' }
}

function stepSingleChar(scenario: ReturnType<typeof createTypingScenario>): void {
  const { editor, position, nextChar } = scenario
  editor.dispatch({
    changes: { from: position, to: position + 1, insert: [Leaf.text(nextChar)] },
  })
  scenario.nextChar = nextChar === 'a' ? 'b' : 'a'
}

test('large document loading (200x sample)', async ({ bench }) => {
  await bench.compare(
    bench('markdownToDoc(largeMarkdown)', () => {
      markdownToDoc(largeMarkdown, { schema: baseEditor.schema })
    }),
    bench('markdownToDoc + createEditor', () => {
      const editor = createEditor({ extension: defineEditorExtension() })
      const doc = markdownToDoc(largeMarkdown, { schema: editor.schema })
      editor.setContent(doc)
    }),
  )
})

test('typing latency (single-char transaction)', async ({ bench }) => {
  const smallScenario = createTypingScenario(smallMarkdown)
  const mediumScenario = createTypingScenario(mediumMarkdown)
  const largeScenario = createTypingScenario(largeMarkdown)

  await bench.compare(
    bench('small (1x sample)', () => {
      stepSingleChar(smallScenario)
    }),
    bench('medium (50x sample)', () => {
      stepSingleChar(mediumScenario)
    }),
    bench('large (200x sample)', () => {
      stepSingleChar(largeScenario)
    }),
  )
})
