import { Popover } from '@base-ui/react/popover'
import {
  getPlotText,
  getVirtualElementFromRange,
  Priority,
  type VirtualElement,
} from '@meowdown/core'
import {
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Node } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'

import { useEditor, useKeymap } from '../context/editor-context.tsx'

import styles from './autocomplete-menu.module.css'
import { CollisionBoundaryContext } from './collision-boundary.ts'

export interface AutocompletePopupItem {
  key: string
  value: string
  label: ReactNode
  detail?: ReactNode
  detailTitle?: string
  kbd?: string
  onSelect: VoidFunction
}

interface ActiveMatch {
  from: number
  to: number
  query: string
}

export interface AutocompletePopupProps {
  regex: RegExp
  testId: string
  items: readonly AutocompletePopupItem[]
  emptyText: string
  filter?: boolean
  followCursor?: boolean
  queryBuilder?: (match: RegExpExecArray) => string
  onOpenChange?: (open: boolean) => void
  onQueryChange?: (query: string) => void
  children?: ReactNode
}

function defaultQueryBuilder(match: RegExpExecArray): string {
  return match[0]
    .slice(1)
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\s]/gu, '')
    .trim()
}

function matchAtSelection(
  state: GardState,
  regex: RegExp,
  queryBuilder: (match: RegExpExecArray) => string,
): ActiveMatch | null {
  const { selection } = state
  if (!selection.empty) return null
  const pos = state.sel.from
  const block = pos.textblockParent
  if (!block || block.type.hasRole(Node.Role.Code)) return null

  const textBefore = getPlotText(block.node).slice(0, pos.pos - block.start)
  const match = regex.exec(textBefore)
  if (!match) return null

  const from = block.start + match.index
  const to = pos.pos
  return {
    from,
    to,
    query: queryBuilder(match),
  }
}

export function AutocompletePopup({
  regex,
  testId,
  items,
  emptyText,
  filter = false,
  followCursor = false,
  queryBuilder = defaultQueryBuilder,
  onOpenChange,
  onQueryChange,
  children,
}: AutocompletePopupProps): ReactElement {
  const editor = useEditor()
  const collisionBoundary = use(CollisionBoundaryContext)
  const [activeMatch, setActiveMatch] = useState<ActiveMatch | null>(null)
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const dismissedRef = useRef<{ from: number; to: number } | null>(null)
  const wasOpenRef = useRef(false)
  const lastQueryRef = useRef('')

  useEffect(() => {
    const updateFromState = (state: GardState) => {
      const next = matchAtSelection(state, regex, queryBuilder)
      if (!next) {
        dismissedRef.current = null
        setActiveMatch(null)
        return
      }
      if (
        dismissedRef.current &&
        dismissedRef.current.from === next.from &&
        dismissedRef.current.to === next.to
      ) {
        setActiveMatch(null)
        return
      }
      dismissedRef.current = null
      setActiveMatch(next)
    }

    updateFromState(editor.state)
    return editor.onUpdate((state) => {
      updateFromState(state)
    })
  }, [editor, regex, queryBuilder])

  const open = activeMatch != null
  const query = activeMatch?.query ?? ''

  useEffect(() => {
    if (wasOpenRef.current !== open) {
      wasOpenRef.current = open
      onOpenChange?.(open)
    }
  }, [open, onOpenChange])

  useEffect(() => {
    if (open && lastQueryRef.current !== query) {
      lastQueryRef.current = query
      onQueryChange?.(query)
      setHighlightedIndex(0)
    } else if (!open && lastQueryRef.current !== '') {
      lastQueryRef.current = ''
      onQueryChange?.('')
    }
  }, [open, query, onQueryChange])

  const filteredItems = useMemo(() => {
    if (!filter || !query) return items
    const needle = query.toLowerCase()
    return items.filter((item) => item.value.toLowerCase().includes(needle))
  }, [items, filter, query])

  const clampedIndex =
    filteredItems.length === 0 ? -1 : Math.min(highlightedIndex, filteredItems.length - 1)

  const selectItem = useCallback(
    (item: AutocompletePopupItem) => {
      if (!activeMatch) return
      const { from, to } = activeMatch
      setActiveMatch(null)
      editor.dispatch({
        changes: { from, to },
        selection: GardSelection.cursor(from),
      })
      item.onSelect()
      editor.focus()
    },
    [activeMatch, editor],
  )

  const dismiss = useCallback(() => {
    if (activeMatch) {
      dismissedRef.current = { from: activeMatch.from, to: activeMatch.to }
    }
    setActiveMatch(null)
  }, [activeMatch])

  const keymap = useMemo((): Record<string, import('@meowdown/core').KeymapHandler> => {
    if (!open) return {}
    return {
      ArrowDown: () => {
        if (filteredItems.length === 0) return false
        setHighlightedIndex((i) => (i + 1) % filteredItems.length)
        return true
      },
      ArrowUp: () => {
        if (filteredItems.length === 0) return false
        setHighlightedIndex((i) => (i - 1 + filteredItems.length) % filteredItems.length)
        return true
      },
      Enter: () => {
        const item = clampedIndex >= 0 ? filteredItems[clampedIndex] : undefined
        if (!item) return false
        selectItem(item)
        return true
      },
      Escape: () => {
        dismiss()
        return true
      },
    }
  }, [open, filteredItems, clampedIndex, selectItem, dismiss])

  useKeymap(keymap, { priority: Priority.high })

  const anchor: VirtualElement | undefined = useMemo(() => {
    if (!activeMatch || !editor.wg) return undefined
    const pos = followCursor ? activeMatch.to : activeMatch.from
    return getVirtualElementFromRange(editor.wg, { from: pos, to: pos })
  }, [activeMatch, followCursor, editor])

  return (
    <>
      {children}
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) dismiss()
        }}
      >
        <Popover.Portal>
          <Popover.Positioner
            anchor={anchor}
            side="bottom"
            align="start"
            sideOffset={4}
            collisionBoundary={collisionBoundary}
            className={styles.Positioner}
          >
            <Popover.Popup
              className={styles.Popup}
              data-testid={testId}
              initialFocus={false}
              finalFocus={false}
              onMouseDown={(event) => event.preventDefault()}
            >
              {filteredItems.length === 0 ? (
                <div className={styles.Item}>{emptyText}</div>
              ) : (
                filteredItems.map((item, index) => (
                  <div
                    key={item.key}
                    role="option"
                    aria-selected={index === clampedIndex}
                    data-highlighted={index === clampedIndex ? '' : undefined}
                    className={styles.Item}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    onClick={() => selectItem(item)}
                  >
                    <span className={item.detail ? styles.Label : undefined}>{item.label}</span>
                    {item.detail ? (
                      <span className={styles.Detail} title={item.detailTitle}>
                        {item.detail}
                      </span>
                    ) : null}
                    {item.kbd && <kbd>{item.kbd}</kbd>}
                  </div>
                ))
              )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </>
  )
}
