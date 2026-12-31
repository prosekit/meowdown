import { defineKeymap, getCaretCodeBlock, type EditorCommand } from '@meowdown/core'
import { noop } from '@ocavue/utils'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

// TODO: Only code blocks have a block menu today. Give every block a menu.

interface CaretMenu extends Wordgard.Plugin.Value {
  open: VoidFunction | undefined
}

const caretMenuPlugin = /* @__PURE__ */ Wordgard.Plugin.define((): CaretMenu => {
  return { open: undefined }
})

/**
 * Sets the function that opens the menu of the code block that holds the
 * caret, so that `Mod-/` can open it. Returns a function that clears it.
 */
export function setCaretCodeBlockMenu(view: Wordgard, open: VoidFunction): VoidFunction {
  const menu = view.plugin(caretMenuPlugin)
  if (!menu) return noop
  menu.open = open
  return () => {
    // The code block that receives the caret can set its opener before the
    // code block that loses the caret clears its own.
    if (menu.open === open) menu.open = undefined
  }
}

const openCodeBlockMenu: EditorCommand = (state, dispatch, view) => {
  const codeBlock = getCaretCodeBlock(state)
  const { head } = state.selection
  if (view == null || !codeBlock || head < codeBlock.start || head > codeBlock.end) return false
  const open = view.plugin(caretMenuPlugin)?.open
  if (open == null) return false
  if (dispatch) open()
  return true
}

/**
 * Opens the menu of the code block that holds the selection with `Mod-/`.
 */
export function defineCodeBlockMenuKeymap(): GardState.Extension {
  return [caretMenuPlugin.extension, defineKeymap({ 'Mod-/': openCodeBlockMenu })]
}
