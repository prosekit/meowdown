import { LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import type { Parser } from '@lezer/common'
import { classHighlighter, highlightTree } from '@lezer/highlight'
import { describe, expect, it } from 'vitest'

import { loadCodeBlockParser } from './code-block-parsers.ts'

function tokenize(parser: Parser | undefined, code: string): string[] {
  const tokens: string[] = []
  if (!parser) return tokens
  highlightTree(parser.parse(code), classHighlighter, (from, to, classes) => {
    tokens.push(`${code.slice(from, to)} ${classes}`)
  })
  return tokens
}

async function tokenizeWithLanguageData(language: string, code: string): Promise<string[]> {
  const description = LanguageDescription.matchLanguageName(languages, language, true)
  const support = await description?.load()
  return tokenize(support?.language.parser, code)
}

async function tokenizeWithCodeBlockParser(language: string, code: string): Promise<string[]> {
  return tokenize(await loadCodeBlockParser(language), code)
}

async function expectSameTokens(language: string, code: string): Promise<void> {
  const tokens = await tokenizeWithCodeBlockParser(language, code)
  expect(tokens.length).toBeGreaterThan(0)
  expect(tokens).toEqual(await tokenizeWithLanguageData(language, code))
}

describe('loadCodeBlockParser', () => {
  it('highlights JavaScript like @codemirror/language-data', async () => {
    const code = 'class A { #b = 1; get c() { return `x${this.#b}` } } // d'
    await expectSameTokens('javascript', code)
    await expectSameTokens('js', code)
  })

  it('highlights JSX like @codemirror/language-data', async () => {
    await expectSameTokens('jsx', 'const a = <B c="d" e={1}>f {g}</B>')
  })

  it('highlights TypeScript like @codemirror/language-data', async () => {
    const code =
      'export function a<T extends B>(c: T | null): c is T { return (c as T) satisfies B }'
    await expectSameTokens('typescript', code)
    await expectSameTokens('ts', code)
  })

  it('highlights TSX like @codemirror/language-data', async () => {
    await expectSameTokens('tsx', 'const a = (b: C): D => <E<F> g={b as G}>h</E>')
  })

  it('highlights JSON like @codemirror/language-data', async () => {
    await expectSameTokens('json', '{ "a": [1, true, null, "b"] }')
  })

  it('highlights C and C++ like @codemirror/language-data', async () => {
    const code = '#include <a.h>\ntemplate <typename T> int b(const T& c) { return c->d + 1; } // e'
    await expectSameTokens('c', code)
    await expectSameTokens('c++', code)
    await expectSameTokens('cpp', code)
  })

  it('highlights CSS like @codemirror/language-data', async () => {
    await expectSameTokens(
      'css',
      '@media (min-width: 1px) { .a > b:hover { color: var(--c, #fff) !important } }',
    )
  })

  it('highlights Go like @codemirror/language-data', async () => {
    await expectSameTokens(
      'go',
      'package a\nfunc b(c []string) (int, error) { return len(c), nil } // d',
    )
  })

  it('highlights Java like @codemirror/language-data', async () => {
    await expectSameTokens(
      'java',
      '@A public final class B<T> { int c(String d) { return d.length() + 1; } }',
    )
  })

  it('highlights Python like @codemirror/language-data', async () => {
    await expectSameTokens(
      'python',
      '@a\nasync def b(c: int = 1) -> str:\n    return f"{c}" if c else None  # d',
    )
  })

  it('highlights Rust like @codemirror/language-data', async () => {
    await expectSameTokens(
      'rust',
      'pub fn a<\'b, T: C>(d: &\'b T) -> Option<u8> { println!("{}", 1); None } // e',
    )
  })

  it('highlights Sass like @codemirror/language-data', async () => {
    await expectSameTokens('sass', '$a: 1px\n.b\n  color: $a\n  &:hover\n    margin: 2px')
  })

  it('highlights SCSS like @codemirror/language-data', async () => {
    await expectSameTokens(
      'scss',
      '$a: 1px;\n.b { color: $a; &:hover { margin: 2px; } @include c(1); }',
    )
  })

  it('highlights XML like @codemirror/language-data', async () => {
    await expectSameTokens('xml', '<?xml version="1.0"?><a b="c"><!-- d --><e/>f &amp; g</a>')
  })

  it('highlights YAML like @codemirror/language-data', async () => {
    const code = 'a: 1\nb:\n  - "c"\n  - true # d\ne: |\n  f'
    await expectSameTokens('yaml', code)
    await expectSameTokens('yml', code)
  })

  it('falls back to @codemirror/language-data for other languages', async () => {
    const code = 'def a(b)\n  puts "#{b}" # c\nend'
    await expectSameTokens('ruby', code)
  })

  it('returns undefined for an unknown language', async () => {
    expect(await loadCodeBlockParser('zzz')).toBeUndefined()
  })
})
