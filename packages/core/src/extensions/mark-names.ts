import type { Mark } from 'wordgard/doc'

export const MARK_NAMES = [
  'mdWikilink',
  'mdImage',
  'mdFile',
  'mdMath',
  'mdMark',
  'mdEm',
  'mdStrong',
  'mdCode',
  'mdLinkText',
  'mdLinkUri',
  'mdLinkTitle',
  'mdDel',
  'mdHighlight',
  'mdTag',
  'mdPack',
] as const

export type MarkName = (typeof MARK_NAMES)[number]

export function isMarkOfType(mark: Mark, name: MarkName): boolean {
  return mark.type.name === name
}

export function isMarkOfTypes(mark: Mark, names: readonly MarkName[]): boolean {
  return names.includes(mark.type.name as MarkName)
}

export const SYNTAX_MARK_NAMES: readonly MarkName[] = ['mdMark', 'mdLinkUri', 'mdLinkTitle']

export const ATOM_MARK_NAMES: readonly MarkName[] = ['mdWikilink', 'mdImage', 'mdFile', 'mdMath']

export const ATOM_SOURCE_MARK_NAMES: readonly MarkName[] = ['mdImage', 'mdWikilink', 'mdFile']
