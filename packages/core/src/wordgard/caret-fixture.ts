import '../style.css'

import '../testing/locator.ts'

import { userEvent } from 'vitest/browser'
import { Leaf, type Plot } from 'wordgard/doc'
import { Transaction } from 'wordgard/state'
import type { GardState } from 'wordgard/state'

import { resetInputModalityForTest } from '../utils/input-modality.ts'
import { mountEditor, type EditorOptions } from '../wordgard.ts'

import { getCaretTail } from './caret-hidden.ts'
import { documentSchema, CodeBlock, CodeBlockLanguage, ListItem, Paragraph } from './schema.ts'
export type MarkMode = NonNullable<EditorOptions['markMode']>
export type Fixture = ReturnType<typeof setupFixture>
export const isApple = /Mac|iPhone|iPad/.test(navigator.platform)

export function findText(doc: Plot.Doc, needle: string) {
  let result = -1
  doc.iterate((node, pos) => {
    if (node.isPlot && node.isTextblock) {
      const index = node.textContent().indexOf(needle)
      if (result < 0 && index >= 0) result = pos + 1 + index
      return false
    }
  })
  if (result === -1) throw new Error('Missing text ' + needle)
  return result
}

export function getSelectionSnapshot(state: GardState, mode?: MarkMode, options?: EditorOptions) {
  const { from, to } = state.selection
  const tail = mode === 'hide' ? getCaretTail(state, from, options) : undefined
  const cursor = tail === 'left' ? '⎦' : tail === 'right' ? '⎣' : '┃'
  const lines: string[] = []
  state.doc.iterate((node, pos) => {
    if (!node.isPlot || !node.isTextblock) return
    let text = node.textContent()
    for (const [offset, marker] of (from === to
      ? [[from, cursor]]
      : [
          [to, '❱'],
          [from, '❰'],
        ]) as [number, string][]) {
      const index = offset - pos - 1
      if (index >= 0 && index <= node.contentLength)
        text = text.slice(0, index) + marker + text.slice(index)
    }
    lines.push(text)
    return false
  })
  return lines.join('\n')
}

const nodes = {
  paragraph: (text = '') => Paragraph.create(text ? [Leaf.text(text)] : []),
  codeBlock: (first: string | { language: string }, text = '') => {
    const code = typeof first === 'string' ? first : text
    const block =
      typeof first === 'string' || !first.language
        ? CodeBlock
        : CodeBlock.withMarks([CodeBlockLanguage.of(first.language)])
    return block.create(code ? [Leaf.text(code)] : [])
  },
  list: (attrs: { kind: 'bullet' }, paragraph: Plot) => {
    return ListItem.of({ ...attrs, collapsed: false, checked: false }).create([paragraph])
  },
  doc: (...blocks: Plot[]) => documentSchema.doc(blocks),
}

export function setupFixture({
  extensionOptions = {},
  parent = document.body,
}: { extensionOptions?: EditorOptions | undefined; parent?: HTMLElement } = {}) {
  resetInputModalityForTest()
  const dom = document.createElement('div')
  parent.append(dom)
  const editor = mountEditor(dom, extensionOptions)
  const view = editor.getEditor()
  return {
    view,
    editor,
    n: nodes,
    dom,
    get state() {
      return view.state
    },
    get doc() {
      return view.state.doc
    },
    get selectionSnapshot() {
      return getSelectionSnapshot(view.state, extensionOptions.markMode, extensionOptions)
    },
    set(doc: Plot.Doc) {
      const changes: { from: number; to: number }[] = []
      doc.iterate((node, pos) => {
        if (!node.isPlot || !node.isTextblock) return
        for (const match of node.textContent().matchAll(/<[ab]>/g)) {
          const from = pos + 1 + match.index
          changes.push({ from, to: from + 3 })
        }
        return false
      })
      view.dispatch({
        annotations: Transaction.addToHistory.of(false),
        changes: { from: 0, to: view.state.doc.length, insert: doc.slice(0) },
      })
      const anchor = changes[0]?.from ?? 1
      view.dispatch({
        annotations: Transaction.addToHistory.of(false),
        changes,
        selection: { anchor, head: changes[1] ? changes[1].from - 3 : anchor },
      })
    },
    [Symbol.dispose]() {
      editor.destroy()
      dom.remove()
    },
  }
}
async function traceSelection(
  fixture: Fixture,
  press: () => Promise<void>,
  times: number,
): Promise<string[]> {
  const steps = new Set([fixture.selectionSnapshot])
  const extraTimes = 2 // We press the key more times than requested to address flaky tests.
  for (let index = 0; index < times + extraTimes; index++) {
    await press()
    steps.add(fixture.selectionSnapshot)
    if (steps.size > times) {
      break
    }
  }
  return Array.from(steps)
}

export async function traceKeySelection(
  fixture: Fixture,
  key: string,
  times: number,
): Promise<string[]> {
  return await traceSelection(fixture, () => userEvent.keyboard(`{${key}}`), times)
}

/**
 * Like {@link traceKeySelection}, but holds Shift through each press.
 */
export async function traceShiftKeySelection(
  fixture: Fixture,
  key: string,
  times: number,
): Promise<string[]> {
  return await traceSelection(fixture, () => userEvent.keyboard(`{Shift>}{${key}}{/Shift}`), times)
}

const WORD_MODIFIER = isApple ? 'Alt' : 'Control'

/**
 * Like {@link traceKeySelection}, but holds the platform's word modifier
 * through each press.
 */
export async function traceWordKeySelection(
  fixture: Fixture,
  key: string,
  times: number,
): Promise<string[]> {
  const keys = `{${WORD_MODIFIER}>}{${key}}{/${WORD_MODIFIER}}`
  return await traceSelection(fixture, () => userEvent.keyboard(keys), times)
}

/**
 * Like {@link traceWordKeySelection}, but also holds Shift through each press.
 */
export async function traceShiftWordKeySelection(
  fixture: Fixture,
  key: string,
  times: number,
): Promise<string[]> {
  const keys = `{Shift>}{${WORD_MODIFIER}>}{${key}}{/${WORD_MODIFIER}}{/Shift}`
  return await traceSelection(fixture, () => userEvent.keyboard(keys), times)
}

/**
 * Render trace steps as one readable snapshot: each document state on its own
 * lines, separated by a dashed rule.
 */
export function formatSelectionSteps(steps: string[]): string {
  const separater = '\n' + '-'.repeat(10) + '\n'
  return steps.join(separater)
}
