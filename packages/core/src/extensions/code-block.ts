import type { GardState } from 'wordgard/state'

import { defineCodeBlockEnter } from './code-block-enter.ts'
import { defineCodeBlockExitKeymap } from './code-block-exit.ts'
import { defineCodeBlockIndentKeymap } from './code-block-indent.ts'
import { defineCodeBlockInputRules } from './code-block-input-rules.ts'
import { defineCodeBlockParseRule } from './code-block-parse-rule.ts'

export type { CodeBlockFenceStyle, MeowdownCodeBlockAttrs } from './node-attrs.ts'

export function defineCodeBlock(): GardState.Extension {
  return [
    defineCodeBlockParseRule(),
    defineCodeBlockInputRules(),
    defineCodeBlockEnter(),
    defineCodeBlockExitKeymap(),
    defineCodeBlockIndentKeymap(),
  ]
}
