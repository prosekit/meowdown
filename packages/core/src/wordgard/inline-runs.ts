import type { Plot } from 'wordgard/doc'
import { Heading, Paragraph } from 'wordgard/types'

import {
  parseInlineRuns,
  parseReferenceDefinition,
  type InlineMark,
  type InlineMarkOptions,
  type ReferenceDefinition,
} from './inline-parser.ts'
import type { MediaOptions } from './media.ts'
import { references } from './references.ts'

export interface InlineOptions extends InlineMarkOptions, MediaOptions {
  markMode?: 'hide' | 'focus' | 'show' | undefined
}

export interface InlineRun {
  from: number
  to: number
  mark: InlineMark
}

const defaults: InlineOptions = {}
const cache = new WeakMap<InlineOptions, WeakMap<Plot, readonly InlineRun[]>>()

const dependencies = new WeakMap<
  readonly InlineRun[],
  Map<string, ReferenceDefinition | undefined>
>()

function referencesMatch(runs: readonly InlineRun[], options: InlineOptions, doc?: Plot.Doc) {
  const keys = dependencies.get(runs)
  if (!keys) return true
  const definitions = doc ? references(doc) : undefined
  for (const [key, previous] of keys) {
    if ((definitions?.get(key) ?? options.referenceDefinitions?.get(key)) !== previous) return false
  }
  return true
}

export function getInlineRuns(
  plot: Plot,
  options: InlineOptions = defaults,
  doc?: Plot.Doc,
): readonly InlineRun[] {
  if (plot.type !== Paragraph.type && plot.type !== Heading) return []
  let blocks = cache.get(options)
  if (!blocks) cache.set(options, (blocks = new WeakMap()))
  const cached = blocks.get(plot)
  if (cached && referencesMatch(cached, options, doc)) return cached
  const text = plot.textContent()
  const referencedKeys = text.includes('[') ? new Set<string>() : undefined
  let referenceDefinitions = options.referenceDefinitions
  if (doc && referencedKeys) {
    const local = references(doc)
    if (local.size > 0)
      referenceDefinitions = referenceDefinitions
        ? new Map([...referenceDefinitions, ...local])
        : local
  }
  const chunks = parseInlineRuns(text, options, {
    isReferenceDefinition: !!parseReferenceDefinition(text),
    referenceDefinitions,
    referencedKeys,
  })
  const ranges: InlineRun[] = []
  const previous = new Map<InlineMark, InlineRun>()
  for (const [from, to, marks] of chunks) {
    for (const mark of marks) {
      const last = previous.get(mark)
      if (last && last.to === from) {
        last.to = to
      } else {
        const range = { from, to, mark }
        previous.set(mark, range)
        ranges.push(range)
      }
    }
  }
  if (referencedKeys?.size) {
    const used = new Map<string, ReferenceDefinition | undefined>()
    for (const key of referencedKeys) used.set(key, referenceDefinitions?.get(key))
    dependencies.set(ranges, used)
  }
  blocks.set(plot, ranges)
  return ranges
}

export function isSyntax(mark: InlineMark): boolean {
  return mark.name === 'mdMark' || mark.name === 'mdLinkUri' || mark.name === 'mdLinkTitle'
}

export type AtomMark = Extract<InlineMark, { name: 'mdWikilink' | 'mdImage' | 'mdFile' }>

export function isAtom(mark: InlineMark): mark is AtomMark {
  return mark.name === 'mdWikilink' || mark.name === 'mdImage' || mark.name === 'mdFile'
}

export function getTextblockDisplayText(
  plot: Plot,
  options: InlineOptions = defaults,
  doc?: Plot.Doc,
) {
  const text = plot.textContent()
  let result = ''
  let offset = 0
  for (const { from, to, mark } of getInlineRuns(plot, options, doc)) {
    if (from < offset || !(isSyntax(mark) || isAtom(mark) || mark.name === 'mdMath')) continue
    result += text.slice(offset, from)
    switch (mark.name) {
      case 'mdWikilink':
        result += mark.attrs.display || mark.attrs.target
        break
      case 'mdImage':
        result += mark.attrs.alt
        break
      case 'mdFile':
        result += mark.attrs.name
        break
      case 'mdMath':
        result += mark.attrs.formula
        break
    }
    offset = to
  }
  return result + text.slice(offset)
}
