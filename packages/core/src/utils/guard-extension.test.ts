import { noop } from '@ocavue/utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Decoration, decoratePlots } from 'wordgard/editor'
import { GardState, Transaction } from 'wordgard/state'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { updateEditorConfig } from '../extensions/editor-config.ts'
import { getMarkRange } from '../extensions/inline-query.ts'
import { Paragraph } from '../extensions/schema.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'

import {
  guardDecorations,
  guardExtender,
  guardFieldCreate,
  guardFieldUpdate,
  guardPlotRanges,
} from './guard-extension.ts'

const error = new Error('boom')

function fail(): never {
  throw error
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(noop)
  vi.stubGlobal('reportError', vi.fn())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function expectReported(feature: string): void {
  expect(console.error).toHaveBeenCalledWith(`[meowdown] Failed to ${feature}:`, error)
  expect(reportError).toHaveBeenCalledWith(error)
}

function setupParagraph() {
  const fixture = setupHeadlessFixture()
  fixture.set(fixture.n.doc(fixture.n.paragraph('foo<a>')))
  return fixture
}

describe('guardExtender', () => {
  it('keeps the transaction', () => {
    const { editor, doc } = setupParagraph()
    editor.use(Transaction.extender.of(guardExtender('extend', fail)))
    editor.commands.insertText({ text: 'x' })
    expect(docToMarkdown(doc)).toBe('foo\n')
    expect(docToMarkdown(editor.doc)).toBe('foox\n')
    expectReported('extend')
  })
})

describe('guardFieldCreate', () => {
  it('starts with the recovery value', () => {
    const { editor } = setupParagraph()
    const field = GardState.Field.define<number>({
      create: guardFieldCreate('create', fail, () => 1),
      update: (value) => value,
    })
    editor.use(field)
    expect(editor.state.field(field)).toBe(1)
    expectReported('create')
  })
})

describe('guardFieldUpdate', () => {
  it('uses the recovery value', () => {
    const { editor } = setupParagraph()
    const field = GardState.Field.define<number>({
      create: () => 1,
      update: guardFieldUpdate<number>('update', fail, () => 2),
    })
    editor.use(field)
    editor.commands.insertText({ text: 'x' })
    expect(editor.state.field(field)).toBe(2)
    expect(docToMarkdown(editor.doc)).toBe('foox\n')
    expectReported('update')
  })
})

describe('guardDecorations', () => {
  it('draws no decorations', () => {
    const { state } = setupParagraph()
    expect(guardDecorations('decorate', fail)(state)).toBe(Decoration.Range.none)
    expectReported('decorate')
  })
})

describe('guardPlotRanges', () => {
  it('keeps the transaction', () => {
    const { editor } = setupParagraph()
    editor.use(
      decoratePlots({ type: Paragraph.type, ranges: guardPlotRanges('decorate a plot', fail) }),
    )
    editor.commands.insertText({ text: 'x' })
    expect(docToMarkdown(editor.doc)).toBe('foox\n')
    expectReported('decorate a plot')
  })
})

describe('a throwing host resolver', () => {
  it('keeps the typed text and the marks of the other textblocks', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>'), n.paragraph('**bar**')))
    updateEditorConfig(editor, { resolveWikilink: fail })
    editor.commands.insertText({ text: '[[Note]]' })
    expect(docToMarkdown(editor.doc)).toBe('foo[[Note]]\n\n**bar**\n')
    expect(getMarkRange(editor.state, 16, 'mdStrong')).toEqual({ from: 14, to: 21 })
    expectReported('parse the inline marks')

    updateEditorConfig(editor, { resolveWikilink: undefined })
    expect(getMarkRange(editor.state, 6, 'mdWikilink')).toEqual({ from: 4, to: 12 })
  })

  it('loads the document without marks', () => {
    const fixture = setupHeadlessFixture({ resolveWikilink: fail })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('[[Note]]')))
    expect(docToMarkdown(editor.doc)).toBe('[[Note]]\n')
    expect(getMarkRange(editor.state, 3, 'mdWikilink')).toBeUndefined()
    expectReported('parse the inline marks')
  })
})
