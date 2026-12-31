import { Node, type Mark, type Plot } from 'wordgard/doc'
import { Decoration, Widget, type Wordgard } from 'wordgard/editor'
import { GardSelection, GardState } from 'wordgard/state'

import { MATH_VIEW_CLASS, MATH_VIEW_PREVIEW_CLASS } from '../class-names.ts'
import { isTextLeaf, MdMath, MdPack, type MdMathAttrs } from '../schema/index.ts'
import { guardWidgetSpec } from '../utils/guard-mark-view.ts'
import { guardDecorations } from '../utils/guard-plugin.ts'
import { loadKaTeX, renderMathInto } from '../utils/katex.ts'

interface MathWidgetParam {
  from: number
  to: number
  formula: string
}

const MathWidget = Widget.define<MathWidgetParam>(
  guardWidgetSpec({
    eq: (a, b) => a.from === b.from && a.to === b.to && a.formula === b.formula,
    render: (value, wg: Wordgard) => {
      const preview = document.createElement('span')
      preview.className = `${MATH_VIEW_PREVIEW_CLASS} ${MATH_VIEW_CLASS}`
      preview.dataset.testid = 'math-preview'
      preview.dataset.sourceFrom = String(value.from)
      preview.dataset.sourceTo = String(value.to)
      preview.contentEditable = 'false'
      preview.style.userSelect = 'none'
      preview.style.webkitUserSelect = 'none'

      preview.addEventListener('mousedown', (event) => {
        event.preventDefault()
        const pos = Math.min(value.from + 1, wg.state.doc.length)
        wg.dispatch({ selection: GardSelection.cursor(pos) })
        wg.focus()
      })

      void loadKaTeX().then((katex) => {
        if (!preview.isConnected) return
        renderMathInto(katex, preview, value.formula, false)
      })

      return preview
    },
  }),
)

function buildMathDecorations(doc: Plot.Doc): Decoration.Point.Set {
  const points: Array<[Decoration.Point, number]> = []

  doc.iterate(0, doc.length, (node, pos) => {
    if (!node.isPlot || !node.isTextblock) return
    if (node.type.hasRole(Node.Role.Code)) return false

    let offset = pos + 1
    let runFrom = -1
    let runTo = -1
    let runMark: Mark<MdMathAttrs> | null = null
    let runPack: Mark | null = null

    const flush = () => {
      if (runMark != null && runFrom >= 0 && runTo > runFrom) {
        const widget = MathWidget.of({
          from: runFrom,
          to: runTo,
          formula: runMark.value.formula,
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
        const mark = MdMath.isInSet(child.marks)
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

const mathDecoField = GardState.Field.define<Decoration.Point.Set>({
  name: 'meowdown-math-decorations',
  create: (state) => buildMathDecorations(state.doc),
  update: (value, tr) => (tr.docChanged ? buildMathDecorations(tr.newDoc) : value),
})

/**
 * Inline math rendering: a KaTeX preview widget on each `MdMath` mark run.
 */
export function defineMath(): GardState.Extension {
  return [
    mathDecoField,
    Decoration.Point.source.of(
      guardDecorations(
        (state) => state.field(mathDecoField, false) ?? Decoration.Point.none,
        Decoration.Point.none,
      ),
    ),
  ]
}
