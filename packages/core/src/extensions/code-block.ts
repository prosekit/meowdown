import { setTextblockType, type Command } from 'wordgard/command'
import { history } from 'wordgard/history'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { defineKeymap, union } from '../editor.ts'
import {
  MeowdownCodeBlock,
  MeowdownParagraph,
  type CodeBlockFenceStyle,
  type MeowdownCodeBlockParam,
} from '../schema/index.ts'

import { defineBlockEnterRule, defineBlockInputRule } from './block-rule.ts'
import { defineCodeBlockExitKeymap } from './code-block-exit.ts'
import { defineCodeBlockIndentKeymap } from './code-block-indent.ts'

export type { CodeBlockFenceStyle }
export type MeowdownCodeBlockAttrs = MeowdownCodeBlockParam

export function setCodeBlock(attrs?: Partial<MeowdownCodeBlockAttrs>): Command.Pure {
  return (target) =>
    setTextblockType(
      target,
      MeowdownCodeBlock.of({
        language: attrs?.language ?? '',
        fenceStyle: attrs?.fenceStyle ?? null,
        fenceLength: attrs?.fenceLength ?? null,
      }),
    )
}

export function toggleCodeBlock(attrs?: Partial<MeowdownCodeBlockAttrs>): Command.Pure {
  return (target) => {
    const block = target.state.sel.from.textblockParent
    if (block?.type === MeowdownCodeBlock) {
      return setTextblockType(target, MeowdownParagraph)
    }
    return setCodeBlock(attrs)(target, null)
  }
}

function makeCodeBlockTag(
  language: string,
  fenceStyle: CodeBlockFenceStyle | null,
): ReturnType<typeof MeowdownCodeBlock.of> {
  return MeowdownCodeBlock.of({ language, fenceStyle, fenceLength: null })
}

function convertParagraphToCodeBlock(
  state: GardState,
  blockBefore: number,
  blockStart: number,
  blockEnd: number,
  parentType: Parameters<typeof state.schema.canContain>[0] | undefined,
  language: string,
  fenceStyle: CodeBlockFenceStyle | null,
): Transaction.Spec | null {
  if (parentType && !state.schema.canContain(parentType, MeowdownCodeBlock)) return null
  const tag = makeCodeBlockTag(language, fenceStyle)
  return {
    changes: [
      { from: blockBefore, to: blockStart, insert: [tag] },
      { from: blockStart, to: blockEnd },
    ],
    selection: GardSelection.cursor(blockStart),
    annotations: history.isolate.of(true),
    scrollIntoView: true,
    userEvent: 'input',
  }
}

function defineFenceInputRule(
  regex: RegExp,
  fenceStyle: CodeBlockFenceStyle | null,
): GardState.Extension {
  return defineBlockInputRule(regex, (state, match) => {
    const block = match[0].from.textblockParent
    if (!block || block.type !== MeowdownParagraph.type) return null
    if (match[0].from.pos !== block.start) return null
    const language = match[1]?.text ?? ''
    return convertParagraphToCodeBlock(
      state,
      block.before,
      block.start,
      match[0].to.pos,
      block.parent?.type,
      language,
      fenceStyle,
    )
  })
}

function defineFenceEnterRule(
  regex: RegExp,
  getAttrs: (match: RegExpMatchArray) => {
    language: string
    fenceStyle: CodeBlockFenceStyle | null
  },
): GardState.Extension {
  return defineBlockEnterRule({
    regex,
    apply: (state, match, block) => {
      if (block.type !== MeowdownParagraph.type) return null
      const { language, fenceStyle } = getAttrs(match)
      return convertParagraphToCodeBlock(
        state,
        block.before,
        block.start,
        block.end,
        block.parent?.type,
        language,
        fenceStyle,
      )
    },
  })
}

function defineCodeBlockKeymap(): GardState.Extension {
  return defineKeymap({
    'Mod-Alt-c': (wg) => toggleCodeBlock()(wg, null),
  })
}

export function defineCodeBlock(): GardState.Extension {
  return union(
    GardState.schemaElement.of(MeowdownCodeBlock),
    defineCodeBlockKeymap(),
    defineFenceInputRule(/^```(\S*)\s$/, null),
    defineFenceEnterRule(/^```(\S*)$/, (match) => ({
      language: match[1] || '',
      fenceStyle: null,
    })),
    defineFenceInputRule(/^~~~(\S*)\s$/, 'tilde'),
    defineFenceEnterRule(/^~~~(\S*)$/, (match) => ({
      language: match[1] || '',
      fenceStyle: 'tilde',
    })),
    defineFenceEnterRule(/^\$\$$/, () => ({
      language: 'math',
      fenceStyle: 'dollar',
    })),
    defineCodeBlockExitKeymap(),
    defineCodeBlockIndentKeymap(),
  )
}
