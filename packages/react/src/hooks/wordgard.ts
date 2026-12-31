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

export function useKeymap(
  bindings: Record<string, () => boolean>,
  options?: { priority?: number },
) {
  const priority = options?.priority
  const extension = useMemo(() => {
    const keys = Object.entries(bindings).map(([key, run]) => KeyBinding.of({ key, run }))
    return priority == null ? keys : GardState.prec.high(keys)
  }, [bindings, priority])
  useExtension(extension)
}
