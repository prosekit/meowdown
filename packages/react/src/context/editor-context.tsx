import {
  defineKeymap,
  withPriority,
  type KeymapHandler,
  type PriorityLevel,
  type TypedEditor,
} from '@meowdown/core'
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { Command } from 'wordgard/command'
import type { GardState } from 'wordgard/state'

const EditorContext = createContext<TypedEditor | null>(null)

export interface EditorProviderProps {
  editor: TypedEditor
  children?: ReactNode | undefined
}

export function EditorProvider({ editor, children }: EditorProviderProps): ReactElement {
  return <EditorContext value={editor}>{children}</EditorContext>
}

export function useEditor(options?: { editor?: TypedEditor | undefined }): TypedEditor {
  const contextEditor = use(EditorContext)
  const editor = options?.editor ?? contextEditor
  if (!editor) {
    throw new Error('[meowdown] useEditor must be used inside a MarkdownEditor')
  }
  return editor
}

export function useExtension(
  extension: GardState.Extension | null | undefined,
  options?: {
    editor?: TypedEditor | undefined
    priority?: PriorityLevel | undefined
  },
): void {
  const editor = useEditor(options)
  const priority = options?.priority

  useEffect(() => {
    if (!extension) return
    const ext = priority ? withPriority(extension, priority) : extension
    return editor.use(ext)
  }, [editor, extension, priority])
}

export function useKeymap(
  keymap: Record<string, KeymapHandler>,
  options?: {
    editor?: TypedEditor | undefined
    priority?: PriorityLevel | undefined
  },
): void {
  const extension = useMemo(() => defineKeymap(keymap), [keymap])
  useExtension(extension, options)
}

export function useEditorDerivedValue<T>(
  derive: (editor: TypedEditor) => T,
  options?: { editor?: TypedEditor | undefined },
): T {
  const editor = useEditor(options)
  const deriveRef = useRef(derive)
  deriveRef.current = derive

  const lastValueRef = useRef<{ initialized: boolean; value: T }>({
    initialized: false,
    value: undefined as T,
  })

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      return editor.onUpdate(() => {
        onStoreChange()
      })
    },
    [editor],
  )

  const getSnapshot = useCallback((): T => {
    const next = deriveRef.current(editor)
    if (lastValueRef.current.initialized && Object.is(lastValueRef.current.value, next)) {
      return lastValueRef.current.value
    }
    lastValueRef.current = { initialized: true, value: next }
    return next
  }, [editor])

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function runCommand(editor: TypedEditor, command: Command | Command.Pure): boolean {
  if (editor.wg) {
    const result = command(editor.wg, null)
    if (typeof result === 'boolean') return result
    editor.wg.dispatch(result)
    return true
  }
  const fallbackTarget = {
    state: editor.state,
    dispatch: (tr: Parameters<TypedEditor['dispatch']>[0]) => editor.dispatch(tr),
  } as Parameters<Command>[0]
  const result = command(fallbackTarget, null)
  if (typeof result === 'boolean') return result
  editor.dispatch(result)
  return true
}

export function canRunCommand(editor: TypedEditor, command: Command.Pure): boolean {
  return command({ state: editor.state }, null) !== false
}
