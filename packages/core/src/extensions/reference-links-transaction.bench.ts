import { test, type Bench, type BenchRegistration } from 'vitest'
import { Leaf, type Plot } from 'wordgard/doc'
import { history } from 'wordgard/history'
import { GardState } from 'wordgard/state'

import { defineFind } from '../wordgard/find.ts'
import { defineInline, flushReferences } from '../wordgard/inline.ts'
import { pendingEditing } from '../wordgard/pending.ts'
import { collectReferenceDefinitions } from '../wordgard/references.ts'
import { documentSchema, Paragraph, schema } from '../wordgard/schema.ts'
import { defineSubstitution } from '../wordgard/substitution.ts'

interface Scenario {
  state: GardState
  position: number
  next: string
}

function paragraph(text: string) {
  return Paragraph.create([Leaf.text(text)])
}

function createScenario(doc: Plot.Doc, target: string): Scenario {
  const state = GardState.create({
    doc,
    config: [schema, pendingEditing, history(), defineInline(), defineSubstitution(), defineFind()],
  })
  let position = -1
  doc.iterate((node, pos) => {
    if (!node.isPlot || !node.isTextblock) return
    const index = node.textContent().indexOf(target)
    if (index >= 0) position = pos + index + target.length
    return false
  })
  if (position < 0) throw new Error(`Text not found: ${target}`)
  return { state, position, next: 'y' }
}

function createOrdinaryEditScenario(blockCount: number, definitionCount: number): Scenario {
  const paragraphs = Array.from({ length: blockCount }, (_, index) => {
    return paragraph(index === 0 ? 'plain target x' : `plain paragraph ${index}`)
  })
  const definitions = Array.from({ length: definitionCount }, (_, index) => {
    return paragraph(`[definition-${index}]: /destination/${index}`)
  })
  return createScenario(documentSchema.doc([...paragraphs, ...definitions]), 'plain target x')
}

function createDefinitionEditScenario(
  blockCount: number,
  dependentCount: number,
  definitionCount: number,
): Scenario {
  const dependents = Array.from({ length: dependentCount }, (_, index) => {
    return paragraph(`dependent ${index} [target][definition-0]`)
  })
  const ordinary = Array.from({ length: blockCount - dependentCount }, (_, index) => {
    return paragraph(`ordinary paragraph ${index}`)
  })
  const definitions = Array.from({ length: definitionCount }, (_, index) => {
    return paragraph(`[definition-${index}]: /destination/${index}/x`)
  })
  return createScenario(
    documentSchema.doc([...dependents, ...ordinary, ...definitions]),
    '/destination/0/x',
  )
}

function registerScenario(
  bench: Bench,
  name: string,
  createScenario: () => Scenario,
  flushRestyle = false,
): BenchRegistration<string> {
  const scenario = createScenario()
  return bench(name, () => {
    const from = scenario.position
    scenario.state = scenario.state.update({
      changes: { from, to: from + 1, insert: [Leaf.text(scenario.next)] },
    }).state
    if (flushRestyle) {
      scenario.state = scenario.state.update({ effects: flushReferences.of(true) }).state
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
  const paragraphs = Array.from({ length: blockCount }, (_, index) => {
    return paragraph(`plain paragraph ${index}`)
  })
  const definitions = Array.from({ length: definitionCount }, (_, index) => {
    return paragraph(`[definition-${index}]: /destination/${index}`)
  })
  return documentSchema.doc([...paragraphs, ...definitions])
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
