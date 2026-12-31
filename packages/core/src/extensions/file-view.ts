import { Node, type Mark, type Plot } from 'wordgard/doc'
import { Decoration, Widget } from 'wordgard/editor'
import { GardState } from 'wordgard/state'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  FILE_VIEW_CLASS,
  FILE_VIEW_ICON_CLASS,
  FILE_VIEW_NAME_CLASS,
  FILE_VIEW_PREVIEW_CLASS,
  FILE_VIEW_SIZE_CLASS,
} from '../class-names.ts'
import { isTextLeaf, MdFile, MdPack, type MdFileAttrs } from '../schema/index.ts'
import { formatFileSize } from '../utils/format-file-size.ts'
import { guardWidgetSpec } from '../utils/guard-mark-view.ts'
import { guardDecorations } from '../utils/guard-plugin.ts'

import { updateEditorConfigEffect } from './editor-config-getter.ts'

export interface FileInfo {
  size?: number | undefined
}

export type FileInfoResolver = (
  href: string,
) => FileInfo | undefined | Promise<FileInfo | undefined>

export interface FileViewOptions {
  resolveFileInfo?: FileInfoResolver | undefined
}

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

export function getFileKind(href: string): string {
  const path = href.split(/[?#]/, 1)[0]
  const dot = path.lastIndexOf('.')
  if (dot < 0) return 'generic'
  const extension = path.slice(dot + 1).toLowerCase()
  return FILE_KIND_BY_EXTENSION.get(extension) ?? 'generic'
}

const SVG_NS = 'http://www.w3.org/2000/svg'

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

interface FileWidgetParam {
  from: number
  to: number
  href: string
  name: string
  resolveFileInfo: FileInfoResolver | undefined
}

const FileWidget = Widget.define<FileWidgetParam>(
  guardWidgetSpec({
    eq: (a, b) =>
      a.from === b.from &&
      a.to === b.to &&
      a.href === b.href &&
      a.name === b.name &&
      a.resolveFileInfo === b.resolveFileInfo,
    render: (value) => {
      const preview = document.createElement('span')
      preview.className = `${FILE_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS} ${FILE_VIEW_CLASS} ${ATOM_VIEW_CLASS}`
      preview.contentEditable = 'false'
      preview.style.userSelect = 'none'
      preview.style.webkitUserSelect = 'none'
      preview.dataset.testid = 'file-pill'
      preview.dataset.fileKind = getFileKind(value.href)
      preview.dataset.sourceFrom = String(value.from)
      preview.dataset.sourceTo = String(value.to)
      preview.title = value.name

      preview.appendChild(buildFileIcon())

      const nameElement = document.createElement('span')
      nameElement.className = FILE_VIEW_NAME_CLASS
      nameElement.textContent = value.name
      preview.appendChild(nameElement)

      const sizeElement = document.createElement('span')
      sizeElement.className = FILE_VIEW_SIZE_CLASS
      sizeElement.dataset.testid = 'file-pill-size'
      preview.appendChild(sizeElement)

      if (value.resolveFileInfo) {
        void Promise.resolve()
          .then(() => value.resolveFileInfo?.(value.href))
          .then(
            (info) => {
              if (!preview.isConnected || !info) return
              const { size } = info
              if (size == null || !Number.isFinite(size) || size < 0) return
              sizeElement.textContent = formatFileSize(size)
            },
            (error) => {
              console.error('[meowdown] resolveFileInfo failed:', error)
            },
          )
      }

      return preview
    },
  }),
)

function buildFileDecorations(
  doc: Plot.Doc,
  options: FileViewOptions | undefined,
): Decoration.Point.Set {
  const points: Array<[Decoration.Point, number]> = []

  doc.iterate(0, doc.length, (node, pos) => {
    if (!node.isPlot || !node.isTextblock) return
    if (node.type.hasRole(Node.Role.Code)) return false

    let offset = pos + 1
    let runFrom = -1
    let runTo = -1
    let runMark: Mark<MdFileAttrs> | null = null
    let runPack: Mark | null = null

    const flush = () => {
      if (runMark != null && runFrom >= 0 && runTo > runFrom) {
        const widget = FileWidget.of({
          from: runFrom,
          to: runTo,
          href: runMark.value.href,
          name: runMark.value.name,
          resolveFileInfo: options?.resolveFileInfo,
        })
        points.push([Decoration.Point.widget(widget, { side: 1 }), runTo])
      }
      runFrom = -1
      runTo = -1
      runMark = null
      runPack = null
    }

    for (const child of node.content) {
      const len = child.length
      if (isTextLeaf(child)) {
        const mark = MdFile.isInSet(child.marks)
        const pack = MdPack.isInSet(child.marks)
        if (mark != null) {
          const sameUnit =
            runMark != null &&
            ((pack != null && runPack != null && pack.eq(runPack)) ||
              (pack == null && runPack == null && mark.eq(runMark)))
          if (sameUnit) {
            runTo = offset + len
          } else {
            flush()
            runFrom = offset
            runTo = offset + len
            runMark = mark
            runPack = pack
          }
        } else {
          flush()
        }
      } else {
        flush()
      }
      offset += len
    }
    flush()
    return false
  })

  return points.length === 0 ? Decoration.Point.none : Decoration.Point.set(points)
}

export function defineFileView(
  getOptions?: (state: GardState) => FileViewOptions,
): GardState.Extension {
  const field = GardState.Field.define<Decoration.Point.Set>({
    name: 'meowdown-file-view-decorations',
    create: (state) => buildFileDecorations(state.doc, getOptions?.(state)),
    update: (value, tr) => {
      const configChanged = tr.effects.some((effect) => effect.is(updateEditorConfigEffect))
      if (!tr.docChanged && !configChanged) return value
      return buildFileDecorations(tr.newDoc, getOptions?.(tr.state))
    },
  })

  return [
    field,
    Decoration.Point.source.of(
      guardDecorations(
        (state) => state.field(field, false) ?? Decoration.Point.none,
        Decoration.Point.none,
      ),
    ),
  ]
}
