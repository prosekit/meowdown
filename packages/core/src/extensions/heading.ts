import { Command, deleteUnit } from 'wordgard/command'
import type { Pos } from 'wordgard/doc'
import { GardState } from 'wordgard/state'

import { toWordgardCommand, type EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'
import { parsePositiveInteger } from '../utils/parse-integer.ts'

import { insertNode, setBlockType, toggleNode, unsetBlockType } from './base-commands.ts'
import { defineTextblockInputRule } from './block-rule.ts'
import { getNodeBuilders } from './builders.ts'
import { isInCodeBlock } from './is-in-code-block.ts'
import type { MeowdownHeadingAttrs } from './node-attrs.ts'
import { Heading } from './schema.ts'

export type { MeowdownHeadingAttrs } from './node-attrs.ts'

export function setHeading(attrs?: Partial<MeowdownHeadingAttrs>): EditorCommand {
  return setBlockType({ type: 'heading', attrs })
}

export function insertHeading(attrs?: Partial<MeowdownHeadingAttrs>): EditorCommand {
  return insertNode({ type: 'heading', attrs })
}

export function toggleHeading(attrs?: Partial<MeowdownHeadingAttrs>): EditorCommand {
  return toggleNode({ type: 'heading', attrs })
}

function toggleHeadingLevel(level: number): EditorCommand {
  return (state, dispatch, view) => {
    return !isInCodeBlock(state) && toggleHeading({ level })(state, dispatch, view)
  }
}

/**
 * The textblock that starts at the caret.
 */
export function getBlockAtCaretStart(state: GardState): Pos.Plot | undefined {
  if (!state.selection.isCursor) return undefined
  const { head } = state.sel
  const block = head.textblockParent
  return block && head.isAtStart(block) ? block : undefined
}

const backspaceUnsetHeading: EditorCommand = (state, dispatch, view) => {
  if (state.readOnly || getBlockAtCaretStart(state)?.type !== Heading) return false
  return unsetBlockType()(state, dispatch, view)
}

function defineHeadingKeymap(): GardState.Extension {
  return [
    defineKeymap({
      'Mod-Alt-1': toggleHeadingLevel(1),
      'Mod-Alt-2': toggleHeadingLevel(2),
      'Mod-Alt-3': toggleHeadingLevel(3),
      'Mod-Alt-4': toggleHeadingLevel(4),
      'Mod-Alt-5': toggleHeadingLevel(5),
      'Mod-Alt-6': toggleHeadingLevel(6),
    }),
    Command.handler(deleteUnit, (view, direction) => {
      return direction === 'backward' && toWordgardCommand(backspaceUnsetHeading)(view, null)
    }),
  ]
}

/**
 * Read the source style of a heading from the DOM, so that it survives a
 * serialize and re-parse cycle.
 */
function defineHeadingParseRule(): GardState.Extension {
  return GardState.parseRule.of({
    selector: 'h1, h2, h3, h4, h5, h6',
    tag: Heading,
    readElement: (element): MeowdownHeadingAttrs => ({
      level: Number(element.tagName.slice(1)),
      setextUnderline: parsePositiveInteger(element.getAttribute('data-setext-underline')) ?? null,
      closingHashes: parsePositiveInteger(element.getAttribute('data-closing-hashes')) ?? null,
    }),
    precedence: 1,
  })
}

export function defineHeading(): GardState.Extension {
  return [
    defineTextblockInputRule(/^#{1,6}\s$/, (match) => {
      return getNodeBuilders().heading({ level: match[0].text.trimEnd().length }).tag
    }),
    defineHeadingKeymap(),
    defineHeadingParseRule(),
  ]
}
