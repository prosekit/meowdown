import { returnTrue } from '@ocavue/utils'
import type { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import {
  MATH_VIEW_CLASS,
  MATH_VIEW_CONTENT_CLASS,
  MATH_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'
import { defineAtomView, getAtomUnitForElement, type AtomPreview } from '../utils/atom-view.ts'
import { loadKaTeX, renderMathInto } from '../utils/katex.ts'
import { NON_PROSE_ATTRS } from '../utils/non-prose-attrs.ts'

import type { MdMathAttrs } from './inline-marks.ts'

function renderMath(attrs: MdMathAttrs, view: Wordgard): AtomPreview<MdMathAttrs> {
  let currentFormula = attrs.formula

  const preview = document.createElement('span')
  preview.className = MATH_VIEW_PREVIEW_CLASS
  preview.dataset.testid = 'math-preview'
  preview.contentEditable = 'false'
  // A non-editable preview swallows clicks, so place the caret at the start
  // of the source ourselves; the reveal decoration then swaps it in.
  preview.addEventListener('mousedown', (event) => {
    event.preventDefault()
    const unit = getAtomUnitForElement(view, preview, 'mdMath')
    if (!unit) return
    view.dispatch({ selection: GardSelection.cursor(unit.from, 1), userEvent: 'select.pointer' })
    view.focus()
  })

  const renderFormula = async (formula: string): Promise<void> => {
    const katex = await loadKaTeX()
    // A newer formula may have rendered while the module loaded.
    if (formula !== currentFormula) return
    renderMathInto(katex, preview, formula, false)
  }
  void renderFormula(currentFormula)

  return {
    dom: preview,
    update: ({ formula }) => {
      if (formula === currentFormula) return
      currentFormula = formula
      void renderFormula(formula)
    },
  }
}

/**
 * Inline math rendering: a KaTeX preview next to the editable `$formula$`
 * source of the `mdMath` mark. CSS decides which of the two is visible; in hide
 * and focus modes the source collapses (`font-size: 0`) and the preview shows,
 * unless the caret is inside the unit (the `.show` reveal decoration), which
 * flips it back.
 */
export function defineMath(): GardState.Extension {
  return defineAtomView<MdMathAttrs>({
    name: 'mdMath',
    viewClass: MATH_VIEW_CLASS,
    contentClass: MATH_VIEW_CONTENT_CLASS,
    contentAttributes: NON_PROSE_ATTRS,
    render: renderMath,
    canUpdate: returnTrue,
    propagateEvent: (event) => event.type !== 'mousedown',
  })
}
