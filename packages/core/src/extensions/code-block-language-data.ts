import { LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import type { Parser } from '@lezer/common'

// `math` is not a @codemirror/language-data name: alias it to LaTeX (the
// legacy stex mode) so the TeX source inside a math block gets highlighted.
const LANGUAGE_ALIASES: Record<string, string> = { math: 'latex' }

/**
 * Loads the parser of the `@codemirror/language-data` language that matches
 * `language`, or `undefined` when none matches.
 */
export async function loadLanguageDataParser(language: string): Promise<Parser | undefined> {
  const description = LanguageDescription.matchLanguageName(
    languages,
    LANGUAGE_ALIASES[language] ?? language,
    true,
  )
  if (!description) return undefined

  const support = description.support ?? (await description.load())
  return support.language.parser
}
