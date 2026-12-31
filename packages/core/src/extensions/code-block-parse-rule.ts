import { GardState } from 'wordgard/state'

import { parseInteger } from '../utils/parse-integer.ts'

import { createCodeBlockTag } from './code-block-tag.ts'
import type { CodeBlockFenceStyle, MeowdownCodeBlockAttrs } from './node-attrs.ts'
import { CodeBlock } from './schema.ts'

function readLanguage(element: Element | null): string {
  if (!element) return ''
  return (
    element.getAttribute('data-language') || /language-(\w+)/.exec(element.className)?.[1] || ''
  )
}

function readFenceStyle(element: Element): CodeBlockFenceStyle | null {
  const raw = element.getAttribute('data-fence-style')
  return raw === 'tilde' || raw === 'indented' || raw === 'dollar' ? raw : null
}

function readFenceLength(element: Element): number | null {
  const length = parseInteger(element.getAttribute('data-fence-length'))
  return length != null && length > 3 ? length : null
}

function readCodeBlockAttrs(element: Element): MeowdownCodeBlockAttrs {
  return createCodeBlockTag({
    language: readLanguage(element) || readLanguage(element.querySelector('code')),
    fenceStyle: readFenceStyle(element),
    fenceLength: readFenceLength(element),
  }).param
}

/**
 * Parse a `pre` element as a code block.
 */
export function defineCodeBlockParseRule(): GardState.Extension {
  return GardState.parseRule.of({
    selector: 'pre',
    tag: CodeBlock,
    readElement: readCodeBlockAttrs,
  })
}
