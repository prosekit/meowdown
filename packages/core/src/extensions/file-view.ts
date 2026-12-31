import type { GardState } from 'wordgard/state'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_CONTENT_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  FILE_VIEW_CLASS,
  FILE_VIEW_CONTENT_CLASS,
  FILE_VIEW_ICON_CLASS,
  FILE_VIEW_NAME_CLASS,
  FILE_VIEW_PREVIEW_CLASS,
  FILE_VIEW_SIZE_CLASS,
} from '../class-names.ts'
import { defineAtomView, type AtomPreview } from '../utils/atom-view.ts'
import { formatFileSize } from '../utils/format-file-size.ts'

import type { MdFileAttrs } from './inline-marks.ts'

/**
 * Metadata a host resolves for one file link, shown on its pill.
 */
export interface FileInfo {
  /**
   * File size in bytes, shown as a human-readable suffix (e.g. `1.4 MB`).
   */
  size?: number | undefined
}

/**
 * Resolve display metadata for a file `href`, directly or as a promise; the
 * pill renders immediately and fills the metadata in when the promise
 * settles. Return `undefined` for a file without metadata (e.g. one that no
 * longer exists). Called once per rendered pill, so the same `href` may
 * resolve repeatedly: cache in the host when resolving is expensive.
 */
export type FileInfoResolver = (
  href: string,
) => FileInfo | undefined | Promise<FileInfo | undefined>

/**
 * Options for {@link defineFileView}.
 */
export interface FileViewOptions {
  /**
   * Resolve the metadata (file size) shown on a pill. Omit to show none.
   */
  resolveFileInfo?: FileInfoResolver | undefined
}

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
function buildFileIcon(): SVGSVGElement {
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

function renderFile(attrs: MdFileAttrs, options?: FileViewOptions): AtomPreview<MdFileAttrs> {
  const preview = document.createElement('span')
  preview.className = `${FILE_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS}`
  preview.contentEditable = 'false'
  preview.dataset.testid = 'file-pill'
  preview.dataset.fileKind = getFileKind(attrs.href)

  const nameElement = document.createElement('span')
  nameElement.className = FILE_VIEW_NAME_CLASS

  const sizeElement = document.createElement('span')
  sizeElement.className = FILE_VIEW_SIZE_CLASS
  sizeElement.dataset.testid = 'file-pill-size'

  preview.append(buildFileIcon(), nameElement, sizeElement)

  const showName = ({ name }: MdFileAttrs): void => {
    nameElement.textContent = name
    // Tooltip fallback for a name the pill truncates with an ellipsis.
    preview.title = name
  }
  showName(attrs)
  void showFileSize(sizeElement, attrs.href, options?.resolveFileInfo)

  return { dom: preview, update: showName }
}

/**
 * Fill the size slot once the host resolves it.
 */
async function showFileSize(
  sizeElement: HTMLElement,
  href: string,
  resolveFileInfo: FileInfoResolver | undefined,
): Promise<void> {
  if (!resolveFileInfo) return
  let info: FileInfo | undefined
  try {
    info = await resolveFileInfo(href)
  } catch (error) {
    console.error('[meowdown] resolveFileInfo failed:', error)
    return
  }
  const size = info?.size
  if (size == null || !Number.isFinite(size) || size < 0) return
  sizeElement.textContent = formatFileSize(size)
}

/**
 * Render a claimed file link or wiki embed (the `mdFile` mark) as an inline
 * pill: a file-kind icon, the file name, and the size once
 * `resolveFileInfo` supplies it. The pill never loads the file's content;
 * clicks are reported through `defineFileClickHandler`.
 */
export function defineFileView(
  getOptions?: (state: GardState) => FileViewOptions,
): GardState.Extension {
  return defineAtomView<MdFileAttrs>({
    name: 'mdFile',
    viewClass: `${FILE_VIEW_CLASS} ${ATOM_VIEW_CLASS}`,
    contentClass: `${FILE_VIEW_CONTENT_CLASS} ${ATOM_VIEW_CONTENT_CLASS}`,
    render: (attrs, view) => renderFile(attrs, getOptions?.(view.state)),
    // A new href changes the file kind and must resolve its metadata afresh.
    canUpdate: (previous, next) => previous.href === next.href,
  })
}
