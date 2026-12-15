import type { Parser } from '@lezer/common'

type ParserLoader = () => Promise<Parser>

async function loadJavaScriptParser(dialect?: string): Promise<Parser> {
  const { parser } = await import('@lezer/javascript')
  return dialect ? parser.configure({ dialect }) : parser
}

async function loadCppParser(): Promise<Parser> {
  return (await import('@lezer/cpp')).parser
}

async function loadSassParser(dialect?: string): Promise<Parser> {
  const { parser } = await import('@lezer/sass')
  return dialect ? parser.configure({ dialect }) : parser
}

async function loadXmlParser(): Promise<Parser> {
  return (await import('@lezer/xml')).parser
}

async function loadYamlParser(): Promise<Parser> {
  return (await import('@lezer/yaml')).parser
}

async function loadJsonParser(): Promise<Parser> {
  return (await import('@lezer/json')).parser
}

/**
 * Languages whose Lezer grammar is its own `@lezer/*` package, keyed by the
 * names and aliases `@codemirror/language-data` gives them.
 */
const lezerParserLoaders: Record<string, ParserLoader> = {
  javascript: () => loadJavaScriptParser(),
  ecmascript: () => loadJavaScriptParser(),
  js: () => loadJavaScriptParser(),
  node: () => loadJavaScriptParser(),
  jsx: () => loadJavaScriptParser('jsx'),
  typescript: () => loadJavaScriptParser('ts'),
  ts: () => loadJavaScriptParser('ts'),
  tsx: () => loadJavaScriptParser('jsx ts'),
  json: loadJsonParser,
  json5: loadJsonParser,
  c: loadCppParser,
  'c++': loadCppParser,
  cpp: loadCppParser,
  css: async () => (await import('@lezer/css')).parser,
  go: async () => (await import('@lezer/go')).parser,
  java: async () => (await import('@lezer/java')).parser,
  python: async () => (await import('@lezer/python')).parser,
  rust: async () => (await import('@lezer/rust')).parser,
  sass: () => loadSassParser('indented'),
  scss: () => loadSassParser(),
  xml: loadXmlParser,
  rss: loadXmlParser,
  wsdl: loadXmlParser,
  xsd: loadXmlParser,
  yaml: loadYamlParser,
  yml: loadYamlParser,
}

/**
 * Loads the Lezer parser for `language`, or `undefined` for an unknown language.
 */
export async function loadCodeBlockParser(language: string): Promise<Parser | undefined> {
  const loadLezerParser = lezerParserLoaders[language.toLowerCase()]
  if (loadLezerParser) return await loadLezerParser()

  const { loadLanguageDataParser } = await import('./code-block-language-data.ts')
  return await loadLanguageDataParser(language)
}
