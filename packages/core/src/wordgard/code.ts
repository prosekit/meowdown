import { setTextblockType, type Command } from 'wordgard/command'
import { Leaf, Mark, type ChangeSet } from 'wordgard/doc'
import { InputRule, KeyBinding } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { defineCodeBlockSyntaxHighlight } from './code-highlight.ts'
import { CodeBlock, CodeBlockLanguage, Fence, Paragraph } from './schema.ts'
import { isSelectionInTableCell } from './table.ts'

export {
  defineCodeBlockSyntaxHighlight,
  getCodeTokens,
  type CodeToken,
  type CodeTokenStyle,
} from './code-highlight.ts'

function selectedCode(state: GardState) {
  if (state.readOnly) return
  const block = state.sel.from.textblockParent
  if (block?.type === CodeBlock.type && state.selection.to <= block.end) return block
}

function adjustIndent(dedent: boolean): Command.Pure {
  return ({ state }) => {
    const block = selectedCode(state)
    if (!block) return false
    const { from, to } = state.selection
    if (!dedent && from === to)
      return {
        changes: state.selection.replaceWith(Leaf.text('\t')),
        selection: GardSelection.cursor(state.selection.from + 1),
        scrollIntoView: true,
      }
    const changes: ChangeSet.Change[] = []
    let start = block.start
    for (const line of block.node.textContent().split('\n')) {
      const end = start + line.length
      if (end >= from && (start <= from || start < to) && line) {
        if (dedent) {
          const prefix = /^(?:\t| {1,4})/.exec(line)
          if (prefix) changes.push({ from: start, to: start + prefix[0].length })
        } else changes.push({ from: start, insert: [Leaf.text('\t')] })
      }
      start = end + 1
    }
    return { changes, scrollIntoView: true }
  }
}

export const indentCodeBlock = adjustIndent(false)
export const dedentCodeBlock = adjustIndent(true)

export const exitCodeBlockAtEnd: Command.Pure = ({ state }) => {
  const block = selectedCode(state)
  if (!block || !state.selection.empty || state.selection.head !== block.end) return false
  const after = block.after
  const next = block.nextSibling
  const selection = GardSelection.cursor(after + 1)
  if (next?.isPlot && next.type === Paragraph.type && next.content.length === 0)
    return { selection, scrollIntoView: true }
  return { changes: { from: after, insert: [Paragraph.create()] }, selection, scrollIntoView: true }
}

function codeTag(language: string, marker = '') {
  let marks = language ? [CodeBlockLanguage.of(language)] : Mark.none
  if (marker === '~~~' || marker === '$$')
    marks = Fence.of({
      fenceLength: undefined,
      fenceStyle: marker === '~~~' ? 'tilde' : 'dollar',
    }).addToSet(marks)
  return CodeBlock.withMarks(marks)
}

export const setCodeBlock: Command.Pure<string> = ({ state }, language) => {
  if (state.readOnly || isSelectionInTableCell(state)) return false
  return setTextblockType({ state }, codeTag(language))
}

export const toggleCodeBlock: Command.Pure<string> = (target, language) => {
  return selectedCode(target.state)
    ? setTextblockType(target, Paragraph)
    : setCodeBlock(target, language)
}

const enterCode: Command.Pure = ({ state }) => {
  if (state.readOnly) return false
  if (selectedCode(state))
    return {
      changes: state.selection.replaceWith(Leaf.text('\n')),
      selection: GardSelection.cursor(state.selection.from + 1),
      scrollIntoView: true,
    }
  const block = state.sel.head.textblockParent
  if (
    !block ||
    block.type !== Paragraph.type ||
    !state.selection.empty ||
    state.selection.head !== block.end ||
    isSelectionInTableCell(state)
  )
    return false
  const text = block.node.textContent()
  const match = /^(`{3}|~~~)(\S*)$/.exec(text)
  if (!match && text !== '$$') return false
  const tag = match ? codeTag(match[2], match[1]) : codeTag('math', '$$')
  return {
    changes: { from: block.before, to: block.after, insert: [tag.create()] },
    selection: GardSelection.cursor(block.start),
    scrollIntoView: true,
  }
}

export const codeEditing: GardState.Extension = [
  defineCodeBlockSyntaxHighlight(),
  KeyBinding.of({ key: 'Tab', run: indentCodeBlock, shift: dedentCodeBlock }),
  KeyBinding.of({ key: 'Mod-Enter', run: exitCodeBlockAtEnd }),
  KeyBinding.of({
    key: 'Enter',
    run: enterCode,
    shift: (target) => {
      return (
        exitCodeBlockAtEnd(target, null) ||
        (selectedCode(target.state) && enterCode(target, null)) ||
        false
      )
    },
  }),
  InputRule.define({
    expr: /^(`{3}|~~~)(\S*) $/,
    apply(state, match) {
      const { from, to } = match[0]
      const block = from.textblockParent
      if (
        !block ||
        block.type !== Paragraph.type ||
        from.pos !== block.start ||
        to.pos !== block.end ||
        isSelectionInTableCell(state)
      )
        return null
      const tag = codeTag(match[2]?.text ?? '', match[1]?.text)
      return {
        changes: { from: block.before, to: block.after, insert: [tag.create()] },
        selection: GardSelection.cursor(block.start),
      }
    },
  }),
]
