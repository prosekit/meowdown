import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import { defineBackspaceEmptyFirstBlock } from '../backspace-empty-first-block.ts'
import {
  insertDefaultBlock,
  insertNode,
  insertText,
  redo,
  removeNode,
  selectAll,
  selectBlock,
  setBlockType,
  setNodeAttrs,
  setNodeAttrsBetween,
  toggleNode,
  toggleWrap,
  undo,
  unsetBlockType,
  wrap,
} from '../base-commands.ts'
import { defineBaseKeymap } from '../base-keymap.ts'
import {
  defineMeowdownBlockquote,
  insertBlockquote,
  setBlockquote,
  toggleBlockquote,
} from '../blockquote.ts'
import {
  insertMarkdown,
  insertTrigger,
  scrollIntoView,
  selectText,
  selectTextBetween,
  turnIntoText,
} from '../commands.ts'
import { getEditorConfig } from '../editor-config.ts'
import { defineHeading, insertHeading, setHeading, toggleHeading } from '../heading.ts'
import { defineMeowdownHorizontalRule, insertHorizontalRule } from '../horizontal-rule.ts'
import { defineHTMLComment } from '../html-comment.ts'
import { defineMeowdownParagraph, setParagraph } from '../paragraph.ts'

/**
 * The commands of this area, by name.
 */
export const blocksCommands = {
  insertText,
  insertNode,
  insertDefaultBlock,
  removeNode,

  wrap,
  toggleWrap,
  setBlockType,
  unsetBlockType,
  toggleNode,
  setNodeAttrs,
  setNodeAttrsBetween,

  selectAll,
  selectBlock,
  selectText,
  selectTextBetween,
  scrollIntoView,

  undo,
  redo,

  setParagraph,
  setHeading,
  insertHeading,
  toggleHeading,
  setBlockquote,
  insertBlockquote,
  toggleBlockquote,
  insertHorizontalRule,

  insertMarkdown,
  insertTrigger,
  turnIntoText,
} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineBlocksArea(): GardState.Extension {
  return [
    defineMeowdownParagraph(),
    defineHeading(),
    defineMeowdownBlockquote(),
    defineMeowdownHorizontalRule(),
    defineHTMLComment(),
    defineBackspaceEmptyFirstBlock((state) => {
      return !!getEditorConfig(state).backspaceDeletesEmptyFirstBlock
    }),
    defineBaseKeymap(),
  ]
}
