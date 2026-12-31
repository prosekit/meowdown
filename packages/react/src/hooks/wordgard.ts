import { GardState, KeyBinding, type EditorHandle } from '@meowdown/core/wordgard'
import { createContext, use, useLayoutEffect, useMemo } from 'react'

export const EditorContext = createContext<EditorHandle | null>(null)

export function useEditor() {
  const handle = use(EditorContext)
  if (!handle) throw new Error('Missing MarkdownEditor context')
  return handle.getEditor()
}

export function useExtension(extension: GardState.Extension | null) {
  const handle = use(EditorContext)
  useLayoutEffect(() => {
    if (handle && extension) return handle.install(extension)
  }, [handle, extension])
}

const precedence = [
  GardState.prec.lowest,
  GardState.prec.low,
  GardState.prec.default,
  GardState.prec.high,
  GardState.prec.highest,
]
export function useKeymap(
  bindings: Record<string, () => boolean>,
  options?: { priority?: number },
) {
  const priority = options?.priority
  const extension = useMemo(() => {
    const keys = Object.entries(bindings).map(([key, run]) => KeyBinding.of({ key, run }))
    const apply = priority == null ? undefined : precedence[priority]
    return apply ? apply(keys) : keys
  }, [bindings, priority])
  useExtension(extension)
}
