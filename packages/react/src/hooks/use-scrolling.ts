import type { TypedEditor } from '@meowdown/core'
import { useEffect, useState } from 'react'

/**
 * Whether a container of the editor scrolls. A scroll starts it, and the next
 * pointer move ends it.
 */
export function useScrolling(editor: TypedEditor): boolean {
  const [scrolling, setScrolling] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const handleScroll = ({ target }: Event) => {
      if (!editor.mounted || !(target instanceof Node)) return
      if (target.contains(editor.view.dom)) setScrolling(true)
    }
    const handleMove = () => setScrolling(false)
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true, signal })
    window.addEventListener('pointermove', handleMove, { passive: true, signal })
    window.addEventListener('mousemove', handleMove, { passive: true, signal })
    return () => controller.abort()
  }, [editor])

  return scrolling
}
