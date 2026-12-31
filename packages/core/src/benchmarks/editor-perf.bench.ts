import { createEditor, type NodeJSON } from '@prosekit/core'
import { test } from 'vitest'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { sampleContent } from '../converters/sample-content.ts'
import { defineEditorExtension, type EditorExtension } from '../extensions/extension.ts'

// Run with:
//   pnpm exec vitest bench packages/core/src/benchmarks/editor-perf.bench.ts --run

const baseEditor = createEditor({ extension: defineEditorExtension() })

function repeatContent(multiplier: number): NodeJSON {
  return {
    type: 'doc',
    content: Array.from({ length: multiplier }, () => sampleContent.content ?? []).flat(),
  }
}

const smallMarkdown = docToMarkdown(baseEditor.schema.nodeFromJSON(sampleContent))
const mediumMarkdown = docToMarkdown(baseEditor.schema.nodeFromJSON(repeatContent(50)))
const largeMarkdown = docToMarkdown(baseEditor.schema.nodeFromJSON(repeatContent(200)))

function createTypingScenario(markdown: string) {
  const editor = createEditor<EditorExtension>({ extension: defineEditorExtension() })
  const doc = markdownToDoc(markdown, { nodes: editor.nodes })
  editor.setContent(doc)
  // Find the first text position so every keystroke mutates an inline text node.
  let position = 1
  editor.state.doc.descendants((node, pos) => {
    if (position > 1) return false
    if (node.isText && node.text && node.text.length > 0) {
      position = pos
      return false
    }
    return true
  })
  return { editor, position, nextChar: 'a' }
}

function stepSingleChar(scenario: ReturnType<typeof createTypingScenario>): void {
  const { editor, position, nextChar } = scenario
  const transaction = editor.state.tr.insertText(nextChar, position, position + 1)
  editor.updateState(editor.state.apply(transaction))
  scenario.nextChar = nextChar === 'a' ? 'b' : 'a'
}

test('large document loading (200x sample)', async ({ bench }) => {
  await bench.compare(
    bench('markdownToDoc(largeMarkdown)', () => {
      markdownToDoc(largeMarkdown, { nodes: baseEditor.nodes })
    }),
    bench('markdownToDoc + createEditor', () => {
      const editor = createEditor({ extension: defineEditorExtension() })
      const doc = markdownToDoc(largeMarkdown, { nodes: editor.nodes })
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
