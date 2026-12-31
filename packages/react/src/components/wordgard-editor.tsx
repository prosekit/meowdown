import { mountEditor, type EditorOptions, type EditorHandle } from '@meowdown/core/wordgard'
import { useLayoutEffect, useRef, useImperativeHandle, type Ref, type ReactNode } from 'react'

export type EditorMode = 'focus' | 'show' | 'hide'
export interface EditorProps extends EditorOptions {
  mode?: EditorMode | undefined
  handleRef?: Ref<EditorHandle> | undefined
  wrapperClassName?: string | undefined
  editorClassName?: string | undefined
  children?: ReactNode | undefined
}

export function MarkdownEditor({
  mode = 'focus',
  handleRef,
  wrapperClassName,
  editorClassName,
  children,
  ...options
}: EditorProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const initialRef = useRef({ ...options, markMode: mode })
  const mountedRef = useRef<EditorHandle | undefined>(undefined)
  const onChangeRef = useRef(options.onDocChange)
  useLayoutEffect(() => {
    onChangeRef.current = options.onDocChange
  }, [options.onDocChange])
  useLayoutEffect(() => {
    const parent = hostRef.current
    if (!parent) return
    const mounted = mountEditor(parent, {
      ...initialRef.current,
      onDocChange: () => onChangeRef.current?.(),
    })
    mountedRef.current = mounted
    return () => {
      mounted.destroy()
      mountedRef.current = undefined
    }
  }, [])
  useImperativeHandle(handleRef, () => {
    if (!mountedRef.current) throw new Error('Editor was not mounted')
    return mountedRef.current
  }, [])
  return (
    <div className={wrapperClassName}>
      <div ref={hostRef} className={editorClassName} />
      {children}
    </div>
  )
}
