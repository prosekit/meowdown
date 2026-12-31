import { Node, type Mark, type Plot } from 'wordgard/doc'
import { Decoration, Widget } from 'wordgard/editor'
import { GardState } from 'wordgard/state'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  WIKILINK_VIEW_CLASS,
  WIKILINK_VIEW_LABEL_CLASS,
  WIKILINK_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'
import { isTextLeaf, MdPack, MdWikilink, type MdWikilinkAttrs } from '../schema/index.ts'
import { guardWidgetSpec } from '../utils/guard-mark-view.ts'
import { guardDecorations } from '../utils/guard-plugin.ts'

export interface WikilinkPayload {
  target: string
}

export interface WikilinkResolution {
  target?: string | undefined
  display?: string | undefined
}

export type WikilinkResolver = (link: WikilinkPayload) => WikilinkResolution | undefined

export interface WikilinkOptions {
  resolveWikilink?: WikilinkResolver | undefined
}

interface WikilinkWidgetParam {
  from: number
  to: number
  target: string
  display: string
}

const WikilinkWidget = Widget.define<WikilinkWidgetParam>(
  guardWidgetSpec({
    eq: (a, b) =>
      a.from === b.from && a.to === b.to && a.target === b.target && a.display === b.display,
    render: (value) => {
      const preview = document.createElement('span')
      preview.className = `${WIKILINK_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS} ${WIKILINK_VIEW_CLASS} ${ATOM_VIEW_CLASS}`
      preview.contentEditable = 'false'
      preview.style.userSelect = 'none'
      preview.style.webkitUserSelect = 'none'
      preview.dataset.testid = 'wikilink'
      preview.dataset.sourceFrom = String(value.from)
      preview.dataset.sourceTo = String(value.to)

      const label = document.createElement('span')
      label.className = WIKILINK_VIEW_LABEL_CLASS
      label.contentEditable = 'false'
      label.textContent = value.display || value.target
      preview.appendChild(label)

      return preview
    },
  }),
)

function buildWikilinkDecorations(doc: Plot.Doc): Decoration.Point.Set {
  const points: Array<[Decoration.Point, number]> = []

  doc.iterate(0, doc.length, (node, pos) => {
    if (!node.isPlot || !node.isTextblock) return
    if (node.type.hasRole(Node.Role.Code)) return false

    let offset = pos + 1
    let runFrom = -1
    let runTo = -1
    let runMark: Mark<MdWikilinkAttrs> | null = null
    let runPack: Mark | null = null

    const flush = () => {
      if (runMark != null && runFrom >= 0 && runTo > runFrom) {
        const widget = WikilinkWidget.of({
          from: runFrom,
          to: runTo,
          target: runMark.value.target,
          display: runMark.value.display,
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
        const mark = MdWikilink.isInSet(child.marks)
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

const wikilinkDecoField = GardState.Field.define<Decoration.Point.Set>({
  name: 'meowdown-wikilink-decorations',
  create: (state) => buildWikilinkDecorations(state.doc),
  update: (value, tr) => (tr.docChanged ? buildWikilinkDecorations(tr.newDoc) : value),
})

/**
 * Render `[[...]]` as an immutable inline label widget placed at the end of
 * each `MdWikilink` mark run.
 */
export function defineWikilink(): GardState.Extension {
  return [
    wikilinkDecoField,
    Decoration.Point.source.of(
      guardDecorations(
        (state) => state.field(wikilinkDecoField, false) ?? Decoration.Point.none,
        Decoration.Point.none,
      ),
    ),
  ]
}
