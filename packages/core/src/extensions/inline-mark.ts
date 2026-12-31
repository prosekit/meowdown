import { once } from '@ocavue/utils'

import type { MarkName } from './mark-names.ts'

export type InlineMarkAttrValue = string | number | boolean | object | null | undefined

export type InlineMarkAttrs = Readonly<Record<string, InlineMarkAttrValue>>

export interface InlineMarkJSON {
  type: MarkName
  attrs?: InlineMarkAttrs | undefined
}

const EMPTY_ATTRS: InlineMarkAttrs = /* @__PURE__ */ Object.freeze({})

function isValueEqual(left: InlineMarkAttrValue, right: InlineMarkAttrValue): boolean {
  if (left === right) return true
  if (left == null || right == null) return false
  if (typeof left !== 'object' || typeof right !== 'object') return false
  const leftEntries = Object.entries(left)
  if (leftEntries.length !== Object.keys(right).length) return false
  const rightRecord = right as Record<string, InlineMarkAttrValue>
  return leftEntries.every(([key, value]) => {
    return isValueEqual(value as InlineMarkAttrValue, rightRecord[key])
  })
}

/**
 * An inline Markdown mark over a range of a textblock. The marks are derived
 * from the text, so the document does not store them.
 */
export class InlineMark {
  readonly type: { readonly name: MarkName }
  readonly attrs: InlineMarkAttrs

  constructor(name: MarkName, attrs: InlineMarkAttrs) {
    this.type = { name }
    this.attrs = attrs
  }

  eq(other: InlineMark): boolean {
    if (this === other) return true
    return this.type.name === other.type.name && isValueEqual(this.attrs, other.attrs)
  }

  toJSON(): InlineMarkJSON {
    return this.attrs === EMPTY_ATTRS
      ? { type: this.type.name }
      : { type: this.type.name, attrs: this.attrs }
  }

  static fromJSON(json: InlineMarkJSON): InlineMark {
    return getMarkBuilders()[json.type].create(json.attrs)
  }
}

export interface MarkBuilder {
  create: (attrs?: object | null) => InlineMark
}

export type MarkBuilders = Record<MarkName, MarkBuilder>

const MARK_DEFAULT_ATTRS: Partial<Record<MarkName, InlineMarkAttrs>> = {
  mdImage: {
    src: '',
    alt: '',
    title: '',
    width: null,
    height: null,
    snapshot: null,
    syntax: null,
    wikiTarget: null,
  },
  mdLinkText: { href: '' },
  mdWikilink: { target: '', display: '' },
  mdFile: { href: '', name: '', title: '' },
  mdMath: { formula: '' },
  mdPack: { key: '', data: null, slot: null, revealInFocus: null, revealInHide: null },
}

const PLAIN_MARK_NAMES = [
  'mdMark',
  'mdEm',
  'mdStrong',
  'mdCode',
  'mdLinkUri',
  'mdLinkTitle',
  'mdDel',
  'mdHighlight',
  'mdTag',
] as const satisfies readonly MarkName[]

function createMarkBuilder(name: MarkName): MarkBuilder {
  const defaults = MARK_DEFAULT_ATTRS[name]
  if (!defaults) {
    const mark = new InlineMark(name, EMPTY_ATTRS)
    return { create: () => mark }
  }
  return {
    create: (attrs) => new InlineMark(name, Object.freeze({ ...defaults, ...attrs })),
  }
}

/**
 * Builders for every inline mark.
 */
export const getMarkBuilders: () => MarkBuilders = /* @__PURE__ */ once((): MarkBuilders => {
  const builders = {} as MarkBuilders
  for (const name of PLAIN_MARK_NAMES) builders[name] = createMarkBuilder(name)
  for (const name of Object.keys(MARK_DEFAULT_ATTRS) as MarkName[]) {
    builders[name] = createMarkBuilder(name)
  }
  return builders
})
