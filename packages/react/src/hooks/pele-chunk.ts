import { render, type RenderOptions } from 'pele'

import { sanitizeSvg } from '../utils/sanitize-svg.ts'

export function renderMermaid(source: string, options: RenderOptions): Element {
  const element = sanitizeSvg(render(source, options).svg)
  if (!element) throw new Error('Invalid SVG output.')
  return element
}

export type MermaidRenderer = typeof renderMermaid

// FIXME: move this file under src/chunks/ and rename it as `mermaid-chunk.ts`
// FIXME: add a eslint rule to ensure that no file can import anything from 'pele', except this file. This is to avoid bloating the bundle size with the entire `pele` library. Same to 'dompurify' and '@perre/highlight' and 'katex'
