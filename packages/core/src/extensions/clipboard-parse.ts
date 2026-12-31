import { once } from '@ocavue/utils'
import { parse, type Node as DocNode } from 'wordgard/doc'

import { parseInteger, parsePositiveInteger } from '../utils/parse-integer.ts'

import { normalizeListAttrs } from './builders.ts'
import { createOpenSlice, type OpenSlice } from './clipboard-slice.ts'
import { nodeFromJSON, type NodeJSONAttrs } from './doc-json.ts'
import type { MeowdownListAttrs, TableColumnAlign } from './node-attrs.ts'
import {
  Blockquote,
  Cell,
  CellAlign,
  CodeBlock,
  getSharedSchema,
  HeaderCell,
  Heading,
  HorizontalRule,
  HTMLComment,
  LineBreak,
  List,
  Paragraph,
  Table,
  TableRow,
} from './schema.ts'

function findSource(element: Element): string | undefined {
  const source = element.matches('td, th') ? element.querySelector(':scope > p[data-md]') : element
  return source?.getAttribute('data-md') ?? undefined
}

// `data-md` holds the exact text, and the children only hold a rendering of it.
function getTextElement(element: Element): Element {
  const source = findSource(element)
  if (source == null) return element
  const result = element.ownerDocument.createElement('span')
  const lines = source.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (i > 0) result.append(element.ownerDocument.createElement('br'))
    if (line) result.append(line)
  }
  return result
}

function readListAttrs(element: Element): MeowdownListAttrs {
  const listTag = element.parentElement?.tagName
  const kindAttribute = element.getAttribute('data-list-kind')
  const kind =
    kindAttribute === 'task' || kindAttribute === 'ordered' || kindAttribute === 'toggle'
      ? kindAttribute
      : listTag === 'OL'
        ? 'ordered'
        : 'bullet'
  const marker = element.getAttribute('data-list-marker')
  const markerGap = parseInteger(element.getAttribute('data-list-marker-gap'))
  return normalizeListAttrs({
    kind,
    order: parseInteger(element.getAttribute('data-list-order')) ?? null,
    checked: element.hasAttribute('data-list-checked'),
    // A copied `<li>` shows its whole content, so it pastes expanded.
    collapsed: element.tagName !== 'LI' && element.hasAttribute('data-list-collapsed'),
    marker: marker === ')' || marker === '*' || marker === '+' ? marker : null,
    taskMarker: element.getAttribute('data-list-task-marker') === 'X' ? 'X' : null,
    markerGap: markerGap === 2 || markerGap === 3 || markerGap === 4 ? markerGap : 1,
  })
}

const getClipboardRules = /* @__PURE__ */ once((): parse.Rule.Set => {
  return parse.Rule.Set.of([
    { selector: 'input, .list-marker, br.ProseMirror-trailingBreak', ignore: true, precedence: 1 },
    { selector: 'br', tag: LineBreak },
    { selector: 'p', tag: Paragraph, contentElement: getTextElement },
    {
      selector: 'h1, h2, h3, h4, h5, h6',
      tag: Heading,
      readElement: (element) => ({
        level: Number(element.tagName.slice(1)),
        setextUnderline:
          parsePositiveInteger(element.getAttribute('data-setext-underline')) ?? null,
        closingHashes: parsePositiveInteger(element.getAttribute('data-closing-hashes')) ?? null,
      }),
      contentElement: getTextElement,
    },
    { selector: 'blockquote', tag: Blockquote },
    {
      selector: 'li, div[data-list-kind], div.prosemirror-flat-list',
      tag: List,
      readElement: readListAttrs,
      contentElement: (element) => element.querySelector(':scope > .list-content') ?? element,
    },
    {
      selector: 'pre',
      tag: CodeBlock,
      readElement: (element) => {
        const fenceStyle = element.getAttribute('data-fence-style')
        const fenceLength = parseInteger(element.getAttribute('data-fence-length'))
        return {
          language: element.getAttribute('data-language') ?? '',
          fenceStyle:
            fenceStyle === 'tilde' || fenceStyle === 'indented' || fenceStyle === 'dollar'
              ? fenceStyle
              : null,
          fenceLength: fenceLength != null && fenceLength > 3 ? fenceLength : null,
        }
      },
      contentElement: 'code',
    },
    {
      selector: 'div.prosekit-horizontal-rule, hr',
      tag: HorizontalRule,
      readElement: (element) => ({ marker: element.getAttribute('data-hr-marker') }),
    },
    {
      selector: 'div[data-html-comment]',
      tag: HTMLComment,
      readElement: (element) => ({ content: element.getAttribute('data-html-comment') ?? '' }),
    },
    { selector: 'table', tag: Table },
    { selector: 'tr', tag: TableRow },
    { selector: 'td', tag: Cell, contentElement: getTextElement },
    { selector: 'th', tag: HeaderCell, contentElement: getTextElement },
    {
      attribute: 'data-align',
      mark: CellAlign,
      readAttribute: (value): TableColumnAlign | typeof parse.Reject => {
        return value === 'left' || value === 'center' || value === 'right' ? value : parse.Reject
      },
    },
  ])
})

/**
 * Parse DOM that meowdown rendered (the clipboard HTML, or a part of an editor
 * or a `MarkdownView`) into document nodes. The text keeps its whitespace.
 */
export function parseClipboardDOM(container: Element | DocumentFragment): readonly DocNode[] {
  return parse(getSharedSchema(), container, {
    ruleSet: getClipboardRules(),
    collapseWhiteSpace: false,
  }).content
}

// The format that `prosemirror-view` writes:
// https://code.haverbeke.berlin/prosemirror/prosemirror-view/src/tag/1.44.3/src/clipboard.ts#L30-L33
const SLICE_PATTERN = /^(\d+) (\d+)(?: -(\d+))? (.*)/

type SliceContext = Array<string | NodeJSONAttrs | null>

function parseSliceContext(json: string): SliceContext {
  try {
    const context = JSON.parse(json) as SliceContext
    return Array.isArray(context) ? context : []
  } catch {
    return []
  }
}

function wrapInContext(slice: OpenSlice, context: SliceContext): OpenSlice {
  let { content, openStart, openEnd } = slice
  for (let i = context.length - 2; i >= 0; i -= 2) {
    const wrapper = nodeFromJSON({
      type: context[i] as string,
      attrs: (context[i + 1] as NodeJSONAttrs | null) ?? undefined,
    })
    if (!wrapper.isPlot) break
    content = [wrapper.tag.create(content)]
    openStart++
    openEnd++
  }
  return { content, openStart, openEnd }
}

/**
 * Parse the HTML that {@link serializeClipboardSlice} writes. It also reads the
 * HTML of meowdown versions that run on ProseMirror.
 */
export function parseClipboardHTML(html: string): OpenSlice {
  const { body } = new window.DOMParser().parseFromString(html, 'text/html')
  const marked = body.querySelector('[data-pm-slice]')
  const container = marked?.parentElement ?? body
  // Some systems put line breaks around the fragment.
  const lineBreaks = Array.from(container.childNodes).filter((child) => {
    return child.nodeType === Node.TEXT_NODE && !child.nodeValue?.trim()
  })
  for (const lineBreak of lineBreaks) lineBreak.remove()
  let content = parseClipboardDOM(container)

  const match = SLICE_PATTERN.exec(marked?.getAttribute('data-pm-slice') ?? '')
  if (!match) return createOpenSlice(content, Infinity, Infinity)
  // The count includes the `<tbody>`, which has no node.
  const wrapperNodes = match[3] ? Number(match[3]) - 1 : 0
  for (let i = 0; i < wrapperNodes; i++) {
    const wrapper = content.at(0)
    if (wrapper?.isPlot) content = wrapper.content
  }
  const slice = createOpenSlice(content, Number(match[1]), Number(match[2]))
  return wrapInContext(slice, parseSliceContext(match[4]))
}
