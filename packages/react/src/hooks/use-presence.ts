import { useLayoutEffect, type RefObject } from 'react'

// Paused and infinite animations never resolve `finished`.
function isFinishing(animation: Animation): boolean {
  return (
    animation.playState === 'running' && animation.effect?.getComputedTiming().endTime !== Infinity
  )
}

async function hideAfterAnimations(element: HTMLElement, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const animations = element.getAnimations().filter(isFinishing)
    if (animations.length === 0) {
      element.style.display = 'none'
      return
    }
    await Promise.allSettled(animations.map((animation) => animation.finished))
  }
}

/**
 * Shows the element while `open` is true, and hides it after its closing CSS
 * transitions end. The element must not set `display` in its `style` prop.
 */
export function usePresence(ref: RefObject<HTMLElement | null>, open: boolean): void {
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    if (open) {
      element.style.display = ''
      return
    }
    const controller = new AbortController()
    void hideAfterAnimations(element, controller.signal)
    return () => controller.abort()
  }, [ref, open])
}
