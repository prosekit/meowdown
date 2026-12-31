import { expect, it } from 'vitest'

import { isReferenceDefinitionNode, markdownToDoc } from '../index.ts'

it('distinguishes standalone reference definitions from task content and ordinary paragraphs', () => {
  const doc = markdownToDoc('[doc]: /docs')
  const task = markdownToDoc('- [ ] [doc]: /docs').firstChild!
  const plain = markdownToDoc('plain')
  expect(isReferenceDefinitionNode(doc.firstChild!, doc, 0)).toBe(true)
  expect(isReferenceDefinitionNode(doc.firstChild!, null, 0)).toBe(true)
  expect(isReferenceDefinitionNode(plain.firstChild!, plain, 0)).toBe(false)
  expect(isReferenceDefinitionNode(doc.firstChild!, task, 0)).toBe(false)
  expect(isReferenceDefinitionNode(doc.firstChild!, task, 1)).toBe(true)
})
