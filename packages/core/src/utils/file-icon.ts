import { FILE_VIEW_ICON_CLASS } from '../class-names.ts'
/**
 * `data-file-kind` values by file extension, for host CSS theming.
 */
const FILE_KIND_BY_EXTENSION: ReadonlyMap<string, string> = new Map([
  ['pdf', 'pdf'],
  ['zip', 'archive'],
  ['tar', 'archive'],
  ['gz', 'archive'],
  ['tgz', 'archive'],
  ['rar', 'archive'],
  ['7z', 'archive'],
  ['doc', 'doc'],
  ['docx', 'doc'],
  ['pages', 'doc'],
  ['xls', 'sheet'],
  ['xlsx', 'sheet'],
  ['csv', 'sheet'],
  ['numbers', 'sheet'],
  ['ppt', 'slides'],
  ['pptx', 'slides'],
  ['key', 'slides'],
  ['mp3', 'audio'],
  ['wav', 'audio'],
  ['m4a', 'audio'],
  ['flac', 'audio'],
  ['ogg', 'audio'],
  ['mp4', 'video'],
  ['mov', 'video'],
  ['mkv', 'video'],
  ['webm', 'video'],
  ['txt', 'text'],
  ['md', 'text'],
])

/**
 * Classify a file destination for the pill's `data-file-kind` attribute.
 */
export function getFileKind(href: string): string {
  const path = href.split(/[?#]/, 1)[0]
  const dot = path.lastIndexOf('.')
  if (dot < 0) return 'generic'
  const extension = path.slice(dot + 1).toLowerCase()
  return FILE_KIND_BY_EXTENSION.get(extension) ?? 'generic'
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/**
 * A minimal document-outline icon, drawn in `currentColor`.
 */
export function buildFileIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('class', FILE_VIEW_ICON_CLASS)
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  for (const shape of [
    'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z',
    'M14 2v4a2 2 0 0 0 2 2h4',
  ]) {
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute('d', shape)
    path.setAttribute('fill', 'none')
    path.setAttribute('stroke', 'currentColor')
    path.setAttribute('stroke-width', '2')
    path.setAttribute('stroke-linecap', 'round')
    path.setAttribute('stroke-linejoin', 'round')
    svg.appendChild(path)
  }
  return svg
}
