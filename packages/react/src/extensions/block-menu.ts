import { defineKeymap, getCaretCodeBlock, type EditorCommand } from '@meowdown/core'
import type { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

// TODO: Only code blocks have a block menu today. Give every block a menu.

const caretMenuOpeners = new WeakMap<Wordgard, VoidFunction>()

/**
 * Sets the function that opens the menu of the code block that holds the
 * caret, so that `Mod-/` can open it. Returns a function that clears it.
 */
export function setCaretCodeBlockMenu(view: Wordgard, open: VoidFunction): VoidFunction {
  caretMenuOpeners.set(view, open)
  return () => {
    // The code block that receives the caret can set its opener before the
    // code block that loses the caret clears its own.
    if (caretMenuOpeners.get(view) === open) caretMenuOpeners.delete(view)
  }
}

const openCodeBlockMenu: EditorCommand = (state, dispatch, view) => {
  const codeBlock = getCaretCodeBlock(state)
  const { head } = state.selection
  if (view == null || !codeBlock || head < codeBlock.start || head > codeBlock.end) return false
  const open = caretMenuOpeners.get(view)
  if (open == null) return false
  if (dispatch) open()
  return true
}

/**
 * Opens the menu of the code block that holds the selection with `Mod-/`.
 */
export function defineCodeBlockMenuKeymap(): GardState.Extension {
  return defineKeymap({ 'Mod-/': openCodeBlockMenu })
}
