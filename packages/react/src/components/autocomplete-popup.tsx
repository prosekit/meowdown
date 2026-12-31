import { PreviewCard } from '@base-ui/react/preview-card'
import { returnFalse, returnTrue } from '@ocavue/utils'
import {
  createContext,
  use,
  useId,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react'

import { AutocompleteExtension } from './autocomplete-extension.tsx'
import styles from './autocomplete-menu.module.css'
import type { AutocompleteState, AutocompleteStore } from './autocomplete-store.ts'
import { CollisionBoundaryContext } from './collision-boundary.ts'

const AutocompleteContext = createContext<AutocompleteStore | undefined>(undefined)

function useAutocompleteStore(): AutocompleteStore {
  const store = use(AutocompleteContext)
  if (!store) {
    throw new Error('[meowdown] an autocomplete item must be used inside an AutocompletePopup')
  }
  return store
}

export function useAutocompleteState(store: AutocompleteStore): AutocompleteState {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState)
}

// The store alone opens and closes the menu.
function ignoreOpenChange(_open: boolean, details: PreviewCard.Root.ChangeEventDetails): void {
  details.cancel()
  details.allowPropagation()
}

function preventDefault(event: MouseEvent): void {
  event.preventDefault()
}

export interface AutocompletePopupProps {
  store: AutocompleteStore
  testId: string
  children: ReactNode
}

/**
 * The popup of an autocomplete menu, placed below the matched text. The focus
 * stays in the editor.
 */
export function AutocompletePopup({
  store,
  testId,
  children,
}: AutocompletePopupProps): ReactElement {
  const collisionBoundary = use(CollisionBoundaryContext)
  const { open, anchor, highlighted, shouldScroll } = useAutocompleteState(store)

  useLayoutEffect(() => {
    if (shouldScroll) highlighted?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [highlighted, shouldScroll])

  return (
    <AutocompleteContext value={store}>
      <AutocompleteExtension store={store} />
      <PreviewCard.Root open={open} onOpenChange={ignoreOpenChange}>
        <PreviewCard.Portal keepMounted>
          <PreviewCard.Positioner
            anchor={anchor}
            side="bottom"
            align="start"
            sideOffset={8}
            alignOffset={-4}
            collisionPadding={8}
            collisionBoundary={collisionBoundary}
            collisionAvoidance={{ side: 'flip', align: 'shift', fallbackAxisSide: 'none' }}
            className={styles.Positioner}
          >
            <PreviewCard.Popup
              role="listbox"
              aria-activedescendant={highlighted?.id}
              className={styles.Popup}
              data-testid={testId}
            >
              {children}
            </PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
    </AutocompleteContext>
  )
}

export interface AutocompleteItemProps {
  /**
   * The text to match against the query.
   */
  value: string
  /**
   * Called after the matched text is deleted.
   */
  onSelect: VoidFunction
  children: ReactNode
}

export function AutocompleteItem({
  value,
  onSelect,
  children,
}: AutocompleteItemProps): ReactElement {
  const store = useAutocompleteStore()
  const id = useId()
  const [element, setElement] = useState<HTMLElement | null>(null)
  const visible = useSyncExternalStore(store.subscribe, () => store.isVisible(value), returnTrue)
  const highlighted = useSyncExternalStore(
    store.subscribe,
    () => element != null && store.getState().highlighted === element,
    returnFalse,
  )

  useLayoutEffect(() => {
    if (element) return store.registerItem(element, value)
  }, [store, element, value])

  return (
    <div
      ref={setElement}
      id={id}
      role="option"
      aria-selected={highlighted}
      data-highlighted={highlighted ? '' : undefined}
      hidden={!visible}
      className={styles.Item}
      // Keep the focus in the editor.
      onPointerDown={preventDefault}
      onMouseDown={preventDefault}
      onMouseMove={(event) => store.highlight(event.currentTarget)}
      onClick={() => {
        store.submit()
        onSelect()
      }}
    >
      {children}
    </div>
  )
}

/**
 * Shown when no item matches the query.
 */
export function AutocompleteEmpty({ children }: { children: ReactNode }): ReactElement {
  const store = useAutocompleteStore()
  const { empty } = useAutocompleteState(store)
  return (
    <div className={styles.Item} hidden={!empty}>
      {children}
    </div>
  )
}
