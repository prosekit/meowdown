import {
  defineNodeAttr,
  defineNodeSpec,
  union,
  type Extension,
  type PlainExtension,
} from '@prosekit/core'
import {
  codeBlockEnterRule,
  codeBlockInputRule,
  defineCodeBlockCommands,
  defineCodeBlockKeymap,
  defineCodeBlockSpec,
  type CodeBlockAttrs,
} from '@prosekit/extensions/code-block'
import {
  createTextBlockInputRuleHandler,
  type TextBlockInputRuleOptions,
} from '@prosekit/extensions/input-rule'

import { parseInteger } from '../utils/parse-integer.ts'

import { defineBlockEnterRule, defineBlockInputRule } from './block-rule.ts'
import { defineCodeBlockExitKeymap } from './code-block-exit.ts'
import { defineCodeBlockIndentKeymap } from './code-block-indent.ts'
import type { NodeName } from './node-names.ts'

export type CodeBlockFenceStyle = 'tilde' | 'indented' | 'dollar'

export interface MeowdownCodeBlockAttrs extends CodeBlockAttrs {
  /**
   * How the code block was written in the source: a tilde fence (`~~~`), an
   * indented block (four leading spaces), or a `$$` math fence. `null` (the
   * default) is a backtick fence, so a block created in the editor serializes
   * to the canonical form.
   */
  fenceStyle?: CodeBlockFenceStyle | null | undefined

  /**
   * The number of characters in the opening fence, kept only when it exceeds
   * CommonMark's three-character minimum. `null` (the default) lets the
   * serializer pick the shortest fence the content allows.
   */
  fenceLength?: number | null | undefined
}

type FenceStyleExtension = Extension<{
  Nodes: { codeBlock: { fenceStyle?: CodeBlockFenceStyle | null | undefined } }
}>

function defineFenceStyleAttr(): FenceStyleExtension {
  return defineNodeAttr<'codeBlock', 'fenceStyle', CodeBlockFenceStyle | null>({
    type: 'codeBlock' satisfies NodeName,
    attr: 'fenceStyle',
    default: null,
    // Only a parsed tilde fence or indented block carries a style; it must
    // survive an editor DOM re-parse.
    toDOM: (value) => (value != null ? ['data-fence-style', value] : null),
    parseDOM: (node) => {
      const raw = node.getAttribute('data-fence-style')
      return raw === 'tilde' || raw === 'indented' || raw === 'dollar' ? raw : null
    },
  })
}

type FenceLengthExtension = Extension<{
  Nodes: { codeBlock: { fenceLength?: number | null | undefined } }
}>

function defineFenceLengthAttr(): FenceLengthExtension {
  return defineNodeAttr<'codeBlock', 'fenceLength', number | null>({
    type: 'codeBlock' satisfies NodeName,
    attr: 'fenceLength',
    default: null,
    // Only a parsed fence longer than three characters carries a length; it
    // must survive an editor DOM re-parse.
    toDOM: (value) => (value != null ? ['data-fence-length', String(value)] : null),
    parseDOM: (node) => {
      const length = parseInteger(node.getAttribute('data-fence-length'))
      return length != null && length > 3 ? length : null
    },
  })
}

type CodeBlockDOMExtension = Extension<{
  Nodes: { codeBlock: CodeBlockAttrs }
}>

/**
 * Re-declare the code block `toDOM` with a `data-code-block` root attribute.
 */
function defineCodeBlockDOM(): CodeBlockDOMExtension {
  return defineNodeSpec<'codeBlock', CodeBlockAttrs>({
    name: 'codeBlock' satisfies NodeName,
    toDOM: (node) => {
      const { language } = node.attrs as CodeBlockAttrs
      return [
        'pre',
        { 'data-code-block': '', 'data-language': language || undefined },
        ['code', { class: language ? `language-${language}` : undefined }, 0],
      ]
    },
  })
}

function getTildeFenceAttrs(match: RegExpMatchArray): MeowdownCodeBlockAttrs {
  return { language: match[1] || '', fenceStyle: 'tilde' }
}

const tildeFenceInputRule: TextBlockInputRuleOptions = {
  regex: /^~~~(\S*)\s$/,
  type: 'codeBlock' satisfies NodeName,
  attrs: getTildeFenceAttrs,
}

function defineTildeFenceEnterRule(): PlainExtension {
  return defineBlockEnterRule({
    regex: /^~~~(\S*)$/,
    type: 'codeBlock' satisfies NodeName,
    attrs: getTildeFenceAttrs,
  })
}

function defineDollarFenceEnterRule(): PlainExtension {
  return defineBlockEnterRule({
    regex: /^\$\$$/,
    type: 'codeBlock' satisfies NodeName,
    attrs: (): MeowdownCodeBlockAttrs => ({ language: 'math', fenceStyle: 'dollar' }),
  })
}

export function defineCodeBlock() {
  return union(
    defineCodeBlockSpec(),
    defineCodeBlockDOM(),
    defineCodeBlockKeymap(),
    defineCodeBlockCommands(),
    defineBlockInputRule(
      codeBlockInputRule.regex,
      createTextBlockInputRuleHandler(codeBlockInputRule),
    ),
    defineBlockEnterRule(codeBlockEnterRule),
    defineFenceStyleAttr(),
    defineFenceLengthAttr(),
    defineBlockInputRule(
      tildeFenceInputRule.regex,
      createTextBlockInputRuleHandler(tildeFenceInputRule),
    ),
    defineTildeFenceEnterRule(),
    defineDollarFenceEnterRule(),
    defineCodeBlockExitKeymap(),
    defineCodeBlockIndentKeymap(),
  )
}
