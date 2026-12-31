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
  const searchRef = useRef(options.onSearchChange)
  const boundaryRef = useRef(options.onExitBoundary)
  const onChangeRef = useRef(options.onDocChange)
  useLayoutEffect(() => {
    searchRef.current = options.onSearchChange
    boundaryRef.current = options.onExitBoundary
    onChangeRef.current = options.onDocChange
  }, [options.onDocChange, options.onSearchChange, options.onExitBoundary])
  useLayoutEffect(() => {
    const parent = hostRef.current
    if (!parent) return
    const mounted = mountEditor(parent, {
      ...initialRef.current,
      onSearchChange: (status) => searchRef.current?.(status),
      onExitBoundary: (payload) => (boundaryRef.current ? boundaryRef.current(payload) : false),
      onDocChange: () => onChangeRef.current?.(),
    })
    mountedRef.current = mounted
    return () => {
      mounted.destroy()
      mountedRef.current = undefined
    }
  }, [])
  const queryRef = useRef(options.searchQuery)
  useLayoutEffect(() => {
    if (queryRef.current === options.searchQuery) return
    queryRef.current = options.searchQuery
    mountedRef.current?.setSearchQuery(options.searchQuery ?? '')
  }, [options.searchQuery])
  useLayoutEffect(() => {
    const next = { ...options, markMode: mode }
    const keys = [
      'markMode',
      'readOnly',
      'placeholder',
      'ariaLabel',
      'lang',
      'dir',
      'spellCheck',
      'writingSuggestions',
      'autoCorrect',
      'autoCapitalize',
      'enterKeyHint',
      'resolveWikilink',
      'resolveFileLink',
      'resolveWikiEmbed',
      'referenceDefinitions',
    ] as const
    if (keys.some((key) => next[key] !== initialRef.current[key])) {
      initialRef.current = next
      mountedRef.current?.updateOptions(next)
    }
  })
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
