import { defineSelectionAffordance } from '@meowdown/core/wordgard'
import { useMemo, useState, type ReactElement } from 'react'

import { useExtension } from '../hooks/wordgard.ts'

import { Icon } from './icon.tsx'
import styles from './selection-menu.module.css'

/**
 * A small button beside a non-empty text selection. React renders the button
 * and the extension shows and places it.
 */
export function SelectionAffordance({ onOpen }: { onOpen: () => void }): ReactElement {
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const extension = useMemo(
    () => (button == null ? null : defineSelectionAffordance(button)),
    [button],
  )
  useExtension(extension)
  return (
    <div className={styles.AffordanceLayer}>
      <button
        ref={setButton}
        type="button"
        className={styles.AffordanceButton}
        data-testid="selection-menu-affordance"
        title="Selection commands"
        aria-label="Selection commands"
        // Keep the editor selection: the button must not take focus.
        onPointerDown={(event) => event.preventDefault()}
        onClick={onOpen}
      >
        <Icon name="sparkles" />
      </button>
    </div>
  )
}
