import { describe, expect, it } from 'vitest'
import { Decoration } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { setupHeadlessFixture } from '../testing/headless.ts'

import {
  defineCodeBlockPreviewPlugin,
  isCodeBlockPreviewHiddenDecoration,
} from './code-block-preview.ts'

function setupPreviewFixture() {
  const fixture = setupHeadlessFixture()
  fixture.editor.use(defineCodeBlockPreviewPlugin())
  return fixture
}

function getHiddenPreviewPositions(state: GardState): number[] {
  const positions: number[] = []
  for (const source of state.facet(Decoration.Point.source)) {
    for (const cursor = source(state).cursor(); cursor.value; cursor.next()) {
      if (isCodeBlockPreviewHiddenDecoration(cursor.value)) positions.push(cursor.from)
    }
  }
  return positions
}

describe('isCodeBlockPreviewHiddenDecoration', () => {
  it('returns false for another decoration', () => {
    const decoration = Decoration.Point.attributes({ class: 'foo' })
    expect(isCodeBlockPreviewHiddenDecoration(decoration)).toBe(false)
  })
})

describe('defineCodeBlockPreviewPlugin', () => {
  it('decorates the code block that holds the caret', () => {
    const fixture = setupPreviewFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo'), n.codeBlock({ language: 'math' }, 'x<a>')))
    expect(getHiddenPreviewPositions(editor.state)).toEqual([5])
  })

  it('decorates nothing while the caret is outside a code block', () => {
    const fixture = setupPreviewFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>'), n.codeBlock({ language: 'math' }, 'x')))
    expect(getHiddenPreviewPositions(editor.state)).toEqual([])
  })

  it('follows the caret', () => {
    const fixture = setupPreviewFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.codeBlock('x<a>'), n.codeBlock('y')))
    expect(getHiddenPreviewPositions(editor.state)).toEqual([0])
    editor.dispatch({ selection: { anchor: 4 } })
    expect(getHiddenPreviewPositions(editor.state)).toEqual([3])
  })
})
