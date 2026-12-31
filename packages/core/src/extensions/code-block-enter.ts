import { Command, enter } from 'wordgard/command'
import { Node, Plot } from 'wordgard/doc'
import { history } from 'wordgard/history'
import { GardSelection, GardState } from 'wordgard/state'

import { chainCommands, toWordgardCommand, type EditorCommand } from '../editor/command.ts'

import { createCodeBlockTag, getSelectedCodeBlock } from './code-block-tag.ts'
import { getEditorConfig } from './editor-config.ts'
import type { MeowdownCodeBlockAttrs } from './node-attrs.ts'
import { LineBreak } from './schema.ts'

interface FenceRule {
  expression: RegExp
  getAttrs: (match: RegExpExecArray) => Partial<MeowdownCodeBlockAttrs>
}

const FENCE_RULES: readonly FenceRule[] = [
  {
    expression: /^```(\S*)$/,
    getAttrs: (match) => ({ language: match[1] }),
  },
  {
    expression: /^~~~(\S*)$/,
    getAttrs: (match) => ({ language: match[1], fenceStyle: 'tilde' }),
  },
  {
    expression: /^\$\$$/,
    getAttrs: () => ({ language: 'math', fenceStyle: 'dollar' }),
  },
]

/**
 * With the caret right after a fence that starts a textblock, turn the
 * textblock into a code block.
 */
const createCodeBlockFromFence: EditorCommand = (state, dispatch, view) => {
  if (state.readOnly || view?.composing || !state.selection.isCursor) return false
  if (getEditorConfig(state).singleParagraph) return false
  const { head } = state.sel
  const block = head.textblockParent
  if (!block?.parent || block.type.hasRole(Node.Role.Code)) return false

  const textBefore = block.node.textContent({ to: head.pos - block.start })
  for (const { expression, getAttrs } of FENCE_RULES) {
    const match = expression.exec(textBefore)
    if (!match) continue
    const tag = createCodeBlockTag(getAttrs(match))
    if (!state.schema.canContain(block.parent.type, tag.type)) return false
    dispatch?.({
      changes: { from: block.before, to: head.pos, insert: [tag] },
      selection: GardSelection.cursor(block.start),
      annotations: history.isolate.of(true),
      scrollIntoView: true,
    })
    return true
  }
  return false
}

/**
 * With the caret at the end of a code block that ends with two line breaks,
 * replace the line breaks with a default block below the code block.
 */
const exitCodeBlockAfterBlankLines: EditorCommand = (state, dispatch) => {
  if (state.readOnly || !state.selection.isCursor) return false
  const codeBlock = getSelectedCodeBlock(state)
  const position = state.selection.head
  if (!codeBlock?.parent || position !== codeBlock.end) return false
  if (!codeBlock.node.textContent().endsWith('\n\n')) return false
  const tag = state.schema.defaultContentPlot(codeBlock.parent.type)
  if (!tag) return false
  dispatch?.({
    changes: { from: position - 2, to: codeBlock.after, insert: [Plot.End, tag.create()] },
    selection: GardSelection.cursor(position),
    scrollIntoView: true,
    userEvent: 'split.textblock',
  })
  return true
}

/**
 * Replace the selection with a line break when it is inside one code block.
 */
export const insertCodeLineBreak: EditorCommand = (state, dispatch) => {
  if (state.readOnly || !getSelectedCodeBlock(state)) return false
  const { from, to } = state.selection
  dispatch?.({
    changes: { from, to, insert: [LineBreak] },
    selection: GardSelection.cursor(from + 1),
    scrollIntoView: true,
    userEvent: 'input',
  })
  return true
}

/**
 * Handle Enter for fences and code blocks. This handles the `enter` command
 * and not the key, because iOS and Android report Enter only as `beforeinput`.
 */
export function defineCodeBlockEnter(): GardState.Extension {
  const command = chainCommands(
    createCodeBlockFromFence,
    exitCodeBlockAfterBlankLines,
    insertCodeLineBreak,
  )
  // Every textblock preserves whitespace, so a later handler or the default
  // handler would take Enter in a paragraph that holds a fence.
  return GardState.prec.high(Command.handler(enter, toWordgardCommand(command)))
}
