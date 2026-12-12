import {
  registerListboxItemElement,
  registerListboxRootElement,
  type ListboxRootProps,
} from '@aria-ui/elements/listbox'
import { Popover } from '@base-ui/react/popover'
import {
  getVirtualElementFromRange,
  type EditorExtension,
  type VirtualElement,
} from '@meowdown/core'
import type { EditorView } from '@prosekit/pm/view'
import { useEditor } from '@prosekit/react'
import {
  createElement,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import menuStyles from './autocomplete-menu.module.css'
import { CollisionBoundaryContext } from './collision-boundary.ts'
import { SelectionAffordance } from './selection-affordance.tsx'
import styles from './selection-menu.module.css'
import type {
  SelectionMenuContext,
  SelectionMenuItem,
  SelectionMenuSearchHandler,
} from './types.ts'

interface SelectionMenuProps {
  onSelectionMenuSearch: SelectionMenuSearchHandler
  /**
   * The selection the menu is open over; the menu is closed when undefined.
   */
  context: SelectionMenuContext | undefined
  /**
   * Requests opening over the current selection (from the affordance).
   */
  onOpen: () => void
  /**
   * Requests closing the menu.
   */
  onClose: () => void
  /**
   * Shows the floating button on a non-empty selection. On by default.
   */
  affordance?: boolean
}

/**
 * A command menu over the current selection: a popover with a filter input and
 * host-supplied rows, anchored to the selected range. Opened imperatively (via
 * `EditorHandle.openSelectionMenu`) or from the selection affordance.
 */
export function SelectionMenu({
  onSelectionMenuSearch,
  context,
  onOpen,
  onClose,
  affordance = true,
}: SelectionMenuProps): ReactNode {
  const editor = useEditor<EditorExtension>()
  const collisionBoundary = use(CollisionBoundaryContext)

  const close = useCallback(() => {
    onClose()
    editor.focus()
  }, [onClose, editor])

  const menuAnchor: VirtualElement | undefined = useMemo(() => {
    if (!context) return
    return getMenuAnchor(editor.view, context.from, context.to)
  }, [context, editor])

  return (
    <>
      {affordance && <SelectionAffordance onOpen={onOpen} />}
      <Popover.Root
        open={!!context}
        onOpenChange={(next) => {
          if (!next) close()
        }}
      >
        <Popover.Portal>
          <Popover.Positioner
            anchor={menuAnchor}
            side="bottom"
            sideOffset={8}
            collisionBoundary={collisionBoundary}
            className={styles.Positioner}
          >
            <Popover.Popup className={styles.Popup} data-testid="selection-menu" finalFocus={false}>
              {context && (
                <SelectionMenuPopup
                  onSelectionMenuSearch={onSelectionMenuSearch}
                  context={context}
                  onClose={close}
                />
              )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </>
  )
}

/**
 * Anchors the menu to the selected range, or to the range's end when the range
 * is taller than a third of the visible height: such a range leaves no room
 * for the menu above or below it.
 */
function getMenuAnchor(view: EditorView, from: number, to: number): VirtualElement {
  const range = getVirtualElementFromRange(view, { from, to })
  if (from === to) return range
  const end = getVirtualElementFromRange(view, { from: to, to })
  const pickAnchor = (): VirtualElement => {
    const visibleHeight = view.dom.ownerDocument.defaultView?.visualViewport?.height ?? Infinity
    return range.getBoundingClientRect().height > visibleHeight / 3 ? end : range
  }
  return {
    getBoundingClientRect: () => pickAnchor().getBoundingClientRect(),
    contextElement: view.dom,
  }
}

registerListboxRootElement()
registerListboxItemElement()

/**
 * The menu content. Mounted only while the menu is open, so its filter state
 *  resets naturally on close.
 */
function SelectionMenuPopup({
  onSelectionMenuSearch,
  context,
  onClose,
}: {
  onSelectionMenuSearch: SelectionMenuSearchHandler
  context: SelectionMenuContext
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<SelectionMenuItem[]>([])
  const [loading, setLoading] = useState(false)
  const [input, setInput] = useState<HTMLInputElement | null>(null)

  const fetchItems = useCallback(
    async (query: string, signal: AbortSignal): Promise<void> => {
      if (signal.aborted) return
      setLoading(true)
      const result = await onSelectionMenuSearch(query, context)
      if (signal.aborted) return
      setItems(result)
      setLoading(false)
    },
    [onSelectionMenuSearch, context],
  )

  useEffect(() => {
    const controller = new AbortController()
    // Defer so the effect body doesn't call setState synchronously.
    queueMicrotask(() => {
      void fetchItems(query, controller.signal)
    })
    return () => {
      controller.abort()
    }
  }, [query, fetchItems])

  return (
    <>
      <input
        ref={setInput}
        autoFocus
        className={styles.Input}
        value={query}
        placeholder="Filter commands..."
        data-testid="selection-menu-input"
        onChange={(event) => setQuery(event.target.value)}
      />
      {createElement(
        'aria-ui-listbox-root',
        {
          class: styles.List,
          query,
          filter: null,
          autoHighlight: true,
          eventTarget: input,
        } satisfies Partial<ListboxRootProps> & { class: string },
        items.map((item) => {
          return createElement(
            'aria-ui-listbox-item',
            {
              key: item.id,
              value: item.id,
              class: menuStyles.Item,
              onselect: () => {
                onClose()
                item.onSelect(context)
              },
            },
            <span className={menuStyles.Label}>{item.label}</span>,
            item.detail ? <span className={menuStyles.Detail}>{item.detail}</span> : null,
          )
        }),
        items.length === 0 ? (
          <div className={styles.Empty}>{loading ? 'Loading...' : 'No commands'}</div>
        ) : null,
      )}
    </>
  )
}
