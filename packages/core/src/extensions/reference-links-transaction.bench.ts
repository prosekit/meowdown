import { test, type Bench, type BenchRegistration } from 'vitest'
import { Leaf, type Plot } from 'wordgard/doc'

import { findText } from '../testing/find-text.ts'
import { setupHeadlessFixture, type TestEditor } from '../testing/headless.ts'

import { triggerInlineMarksEffect } from './inline-mark-plugin.ts'
import { collectReferenceDefinitions } from './reference-links.ts'

interface Scenario {
  editor: TestEditor
  position: number
  next: string
}

function findTextOrThrow(doc: Plot.Doc, search: string): number {
  const found = findText(doc, search)
  if (found < 0) throw new Error(`Text not found: ${search}`)
  return found
}

function wakeEditor(editor: TestEditor): void {
  editor.dispatch({ effects: triggerInlineMarksEffect.of(null) })
}

function createOrdinaryEditScenario(blockCount: number, definitionCount: number): Scenario {
  const { editor, n } = setupHeadlessFixture()
  const paragraphs = Array.from({ length: blockCount }, (_, index) => {
    return n.paragraph(index === 0 ? 'plain target x' : `plain paragraph ${index}`)
  })
  const definitions = Array.from({ length: definitionCount }, (_, index) => {
    return n.paragraph(`[definition-${index}]: /destination/${index}`)
  })
  editor.set(n.doc(...paragraphs, ...definitions))
  wakeEditor(editor)
  return { editor, position: findTextOrThrow(editor.state.doc, 'x'), next: 'y' }
}

function createDefinitionEditScenario(
  blockCount: number,
  dependentCount: number,
  definitionCount: number,
): Scenario {
  const { editor, n } = setupHeadlessFixture()
  const dependents = Array.from({ length: dependentCount }, (_, index) => {
    return n.paragraph(`dependent ${index} [target][definition-0]`)
  })
  const ordinary = Array.from({ length: blockCount - dependentCount }, (_, index) => {
    return n.paragraph(`ordinary paragraph ${index}`)
  })
  const definitions = Array.from({ length: definitionCount }, (_, index) => {
    return n.paragraph(`[definition-${index}]: /destination/${index}/x`)
  })
  editor.set(n.doc(...dependents, ...ordinary, ...definitions))
  wakeEditor(editor)
  return {
    editor,
    position: findTextOrThrow(editor.state.doc, '/destination/0/x') + 15,
    next: 'y',
  }
}

function registerScenario(
  bench: Bench,
  name: string,
  createScenario: () => Scenario,
  flushRestyle = false,
): BenchRegistration<string> {
  const scenario = createScenario()
  return bench(name, () => {
    scenario.editor.dispatch({
      changes: {
        from: scenario.position,
        to: scenario.position + 1,
        insert: [Leaf.text(scenario.next)],
      },
    })
    if (flushRestyle) {
      wakeEditor(scenario.editor)
    }
    scenario.next = scenario.next === 'x' ? 'y' : 'x'
  })
}

test('ordinary edit', async ({ bench }) => {
  await bench.compare(
    registerScenario(bench, '1000 blocks, 20 definitions', () => {
      return createOrdinaryEditScenario(1_000, 20)
    }),
    registerScenario(bench, '1000 blocks, 100 definitions', () => {
      return createOrdinaryEditScenario(1_000, 100)
    }),
    registerScenario(bench, '1000 blocks, 400 definitions', () => {
      return createOrdinaryEditScenario(1_000, 400)
    }),
    registerScenario(bench, '1000 blocks, 1000 definitions', () => {
      return createOrdinaryEditScenario(1_000, 1_000)
    }),
    registerScenario(bench, '4000 blocks, 20 definitions', () => {
      return createOrdinaryEditScenario(4_000, 20)
    }),
    registerScenario(bench, '16000 blocks, 1000 definitions', () => {
      return createOrdinaryEditScenario(16_000, 1_000)
    }),
  )
})

test('definition keystroke', async ({ bench }) => {
  await bench.compare(
    registerScenario(bench, '1000 blocks, 100 dependents, 20 definitions', () => {
      return createDefinitionEditScenario(1_000, 100, 20)
    }),
    registerScenario(bench, '4000 blocks, 400 dependents, 20 definitions', () => {
      return createDefinitionEditScenario(4_000, 400, 20)
    }),
    registerScenario(bench, '1000 blocks, 1000 dependents, 20 definitions', () => {
      return createDefinitionEditScenario(1_000, 1_000, 20)
    }),
  )
})

test('definition edit and flush', async ({ bench }) => {
  await bench.compare(
    registerScenario(
      bench,
      '1000 blocks, 100 dependents, 20 definitions',
      () => createDefinitionEditScenario(1_000, 100, 20),
      true,
    ),
    registerScenario(
      bench,
      '4000 blocks, 400 dependents, 20 definitions',
      () => createDefinitionEditScenario(4_000, 400, 20),
      true,
    ),
    registerScenario(
      bench,
      '1000 blocks, 1000 dependents, 20 definitions',
      () => createDefinitionEditScenario(1_000, 1_000, 20),
      true,
    ),
  )
})

function createIndexDocument(blockCount: number, definitionCount: number): Plot.Doc {
  const { n } = setupHeadlessFixture()
  const paragraphs = Array.from({ length: blockCount }, (_, index) => {
    return n.paragraph(`plain paragraph ${index}`)
  })
  const definitions = Array.from({ length: definitionCount }, (_, index) => {
    return n.paragraph(`[definition-${index}]: /destination/${index}`)
  })
  return n.doc(...paragraphs, ...definitions)
}

test('reference index scan', async ({ bench }) => {
  const docWithTwentyDefinitions = createIndexDocument(1_000, 20)
  const docWithThousandDefinitions = createIndexDocument(1_000, 1_000)
  const largeDoc = createIndexDocument(4_000, 20)
  collectReferenceDefinitions(docWithTwentyDefinitions)
  collectReferenceDefinitions(docWithThousandDefinitions)
  collectReferenceDefinitions(largeDoc)

  await bench.compare(
    bench('1000 blocks, 20 definitions', () => {
      collectReferenceDefinitions(docWithTwentyDefinitions)
    }),
    bench('1000 blocks, 1000 definitions', () => {
      collectReferenceDefinitions(docWithThousandDefinitions)
    }),
    bench('4000 blocks, 20 definitions', () => {
      collectReferenceDefinitions(largeDoc)
    }),
  )
})
