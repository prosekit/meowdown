import {
  defineKeymap,
  withPriority,
  type EditorCommand,
  type Priority,
  type TypedEditor,
} from '@meowdown/core'
import { noop } from '@ocavue/utils'
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import type { GardState } from 'wordgard/state'

const EditorContext = createContext<TypedEditor | undefined>(undefined)

/**
 * Props of `EditorProvider`.
 */
export interface EditorProviderProps {
  editor: TypedEditor
  children?: ReactNode
}

/**
 * Provide an editor to the hooks below.
 */
export function EditorProvider({ editor, children }: EditorProviderProps): ReactNode {
  return <EditorContext value={editor}>{children}</EditorContext>
}

/**
 * Options of `useEditor`.
 */
export interface UseEditorOptions {
  /**
   * Re-render the component on every editor update.
   *
   * @default false
   */
  update?: boolean
}

function subscribeNothing(): VoidFunction {
  return noop
}

/**
 * Return the editor of the nearest `EditorProvider`.
 */
export function useEditor(options?: UseEditorOptions): TypedEditor {
  const editor = useContext(EditorContext)
  if (!editor) {
    throw new Error('[meowdown] useEditor must be used inside an EditorProvider')
  }
  const update = options?.update ?? false
  const subscribe = useMemo(() => {
    return update ? (notify: VoidFunction) => editor.onUpdate(notify) : subscribeNothing
  }, [editor, update])
  useSyncExternalStore(subscribe, () => (update ? editor.state : undefined))
  return editor
}

/**
 * Options of the hooks that accept an explicit editor.
 */
export interface EditorHookOptions {
  /**
   * The editor to use. Defaults to the editor of the nearest `EditorProvider`.
   */
  editor?: TypedEditor

  /**
   * The precedence level of the extension.
   */
  priority?: Priority
}

function useEditorFrom(options: EditorHookOptions | undefined): TypedEditor {
  const contextEditor = useContext(EditorContext)
  const editor = options?.editor ?? contextEditor
  if (!editor) {
    throw new Error('[meowdown] an editor hook must be used inside an EditorProvider')
  }
  return editor
}

/**
 * Add an extension to the editor while the component is mounted. Pass a
 * stable value (`useMemo`), or the extension is added again on each render.
 */
export function useExtension(
  extension: GardState.Extension | null | undefined,
  options?: EditorHookOptions,
): void {
  const editor = useEditorFrom(options)
  const priority = options?.priority
  useEffect(() => {
    if (extension == null) return
    return editor.use(priority == null ? extension : withPriority(extension, priority))
  }, [editor, extension, priority])
}

/**
 * Bind keys to commands while the component is mounted. Pass a stable object.
 */
export function useKeymap(
  keymap: Record<string, EditorCommand>,
  options?: EditorHookOptions,
): void {
  const extension = useMemo(() => defineKeymap(keymap), [keymap])
  useExtension(extension, options)
}

/**
 * Derive a value from the editor and re-render when the value changes. The
 * function must return the same reference for equal data.
 */
export function useEditorDerivedValue<Value>(
  derive: (editor: TypedEditor) => Value,
  options?: EditorHookOptions,
): Value {
  const editor = useEditorFrom(options)
  const subscribe = useMemo(() => {
    return (notify: VoidFunction) => {
      const stopUpdate = editor.onUpdate(notify)
      const stopMount = editor.onMountChange(notify)
      return () => {
        stopUpdate()
        stopMount()
      }
    }
  }, [editor])
  return useSyncExternalStore(subscribe, () => derive(editor))
}
