import { useCallback, useLayoutEffect, useRef, useState, type SetStateAction } from 'react'

export function useHandlePosition<T>() {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<T>()
  const [visible, setVisible] = useState(false)
  const show = useCallback((value: SetStateAction<T | undefined>) => {
    setVisible(true)
    setPosition(value)
  }, [])
  const hide = useCallback(() => setVisible(false), [])
  useLayoutEffect(() => {
    if (visible || !position || !ref.current) return
    let active = true
    const transitions = ref.current.getAnimations({ subtree: true }).filter((animation) => {
      return animation instanceof CSSTransition && animation.transitionProperty === 'opacity'
    })
    void Promise.allSettled(transitions.map((animation) => animation.finished)).then(() => {
      if (active) setPosition(undefined)
    })
    return () => {
      active = false
    }
  }, [position, visible])
  return { ref, position, show, hide, visible }
}
