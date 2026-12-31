import { Menu } from '@base-ui/react/menu'
import {
  useCallback,
  useRef,
  type DragEvent,
  type FocusEvent,
  type ReactElement,
  type ReactNode,
} from 'react'

import type { IconName } from '../class-names.ts'

import { Icon } from './icon.tsx'
import styles from './table-handle.module.css'

export interface TableHandleItemProps {
  children: ReactNode
  onSelect: VoidFunction
  testId: string
  active?: boolean
  danger?: boolean
}

export function TableHandleItem({
  children,
  onSelect,
  testId,
  active = false,
  danger = false,
}: TableHandleItemProps): ReactNode {
  return (
    <Menu.Item
      className={styles.MenuItem}
      onClick={onSelect}
      data-testid={testId}
      data-active={active ? '' : undefined}
      data-danger={danger ? '' : undefined}
    >
      {children}
    </Menu.Item>
  )
}

// The menu opens with its first item highlighted.
function focusFirstItem(event: FocusEvent<HTMLElement>): void {
  const { target, currentTarget, relatedTarget } = event
  if (target !== currentTarget || currentTarget.contains(relatedTarget)) return
  currentTarget.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
}

export interface TableHandleMenuProps {
  icon: IconName
  label: string
  testId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * Called when the user presses the handle, before a click or a drag.
   */
  onPress: VoidFunction
  onDragStart: (event: DragEvent) => void
  children: ReactNode
}

/**
 * A grip that opens a menu on click and starts a drag.
 */
export function TableHandleMenu({
  icon,
  label,
  testId,
  open,
  onOpenChange,
  onPress,
  onDragStart,
  children,
}: TableHandleMenuProps): ReactElement {
  const triggerRef = useRef<HTMLDivElement>(null)
  // The press moves the focus, which can close the menu before the click.
  const openAtPressRef = useRef(false)

  const handleOpenChange = useCallback(
    (nextOpen: boolean, details: Menu.Root.ChangeEventDetails) => {
      const { event } = details
      // The click handler of the trigger closes the menu.
      if (!nextOpen && event.target instanceof Node && triggerRef.current?.contains(event.target)) {
        details.cancel()
        return
      }
      onOpenChange(nextOpen)
    },
    [onOpenChange],
  )

  const handlePointerDown = useCallback(() => {
    openAtPressRef.current = open
    onPress()
  }, [open, onPress])
  const handleClick = useCallback(() => onOpenChange(!openAtPressRef.current), [onOpenChange])

  return (
    <>
      {/* Not a `button` element: Firefox cannot drag buttons. */}
      <div
        ref={triggerRef}
        role="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        className={styles.Trigger}
        data-testid={testId}
        draggable
        onPointerDown={handlePointerDown}
        onClick={handleClick}
        onDragStart={onDragStart}
      >
        <Icon name={icon} />
      </div>
      <Menu.Root open={open} onOpenChange={handleOpenChange} modal={false}>
        <Menu.Portal>
          <Menu.Positioner
            anchor={triggerRef}
            align="start"
            sideOffset={6}
            className={styles.MenuPositioner}
          >
            <Menu.Popup
              className={styles.MenuPopup}
              aria-label={label}
              finalFocus={false}
              onFocus={focusFirstItem}
              data-testid={`${testId}-menu`}
            >
              {children}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </>
  )
}
