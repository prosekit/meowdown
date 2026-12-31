import { defineKeymap, MeowdownCodeBlock } from '@meowdown/core'
import type { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

// TODO: Only code blocks have a block menu today. Give every block a menu.

const caretMenuOpeners = new WeakMap<Wordgard, VoidFunction>()

/**
 * Sets the function that opens the menu of the code block that holds the
 * caret, so that `Mod-/` can open it. Returns a function that clears it.
 */
export function setCaretCodeBlockMenu(wg: Wordgard, open: VoidFunction): VoidFunction {
  caretMenuOpeners.set(wg, open)
  return () => {
    // The code block that receives the caret can set its opener before the
    // code block that loses the caret clears its own.
    if (caretMenuOpeners.get(wg) === open) caretMenuOpeners.delete(wg)
  }
}

function openCodeBlockMenu(wg: Wordgard): boolean {
  const { sel } = wg.state
  const fromBlock = sel.from.textblockParent
  const toBlock = sel.to.textblockParent
  if (!fromBlock || !toBlock || fromBlock.type !== MeowdownCodeBlock) return false
  if (fromBlock.before !== toBlock.before) return false
  const open = caretMenuOpeners.get(wg)
  if (open == null) return false
  open()
  return true
}

/**
 * Opens the menu of the code block that holds the selection with `Mod-/`.
 */
export function defineCodeBlockMenuKeymap(): GardState.Extension {
  return defineKeymap({ 'Mod-/': openCodeBlockMenu })
}
