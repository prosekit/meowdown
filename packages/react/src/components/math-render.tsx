import { renderMathInto, type KaTeXRender } from '@meowdown/core'
import { useLayoutEffect, useRef, type MouseEventHandler, type ReactElement } from 'react'

interface MathRenderProps {
  /**
   * The KaTeX render function
   */
  katex: KaTeXRender
  formula: string
  displayMode: boolean
  className?: string
  'data-testid'?: string
  'data-language'?: string
  'data-code'?: string
  /**
   * Marks the host as a horizontal scroller.
   */
  'data-scroll-x'?: boolean
  onMouseDown?: MouseEventHandler
}

/**
 * KaTeX output rendered into a real element, the same way the editor's
 * `MathMarkView` does. A span host matches KaTeX's own output shape; display
 * mode emits a block-level `math[display="block"]` element.
 */
export function MathRender(props: MathRenderProps): ReactElement {
  const { katex, formula, displayMode, className, onMouseDown } = props
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    renderMathInto(katex, element, formula, displayMode)
  }, [katex, formula, displayMode])
  return (
    <span
      ref={ref}
      className={className}
      contentEditable={false}
      data-testid={props['data-testid']}
      data-language={props['data-language']}
      data-code={props['data-code']}
      data-scroll-x={props['data-scroll-x']}
      onMouseDown={onMouseDown}
    />
  )
}
