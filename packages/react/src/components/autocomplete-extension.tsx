import {
  AutocompleteRule,
  defineAutocomplete,
  getIsComposing,
  type TypedEditor,
} from '@meowdown/core'
import { useEffect, useMemo } from 'react'
import { Command, enter } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'
import { GardState } from 'wordgard/state'

import { useEditor, useExtension } from '../hooks/use-editor.tsx'

import type { AutocompleteStore } from './autocomplete-store.ts'

const MATCH_SELECTOR = '.prosekit-autocomplete-match'

function defineAutocompleteKeys(store: AutocompleteStore): GardState.Extension {
  return GardState.prec.highest([
    Wordgard.domEventHandler('keydown', (event, view) => {
      if (!store.getState().open || event.isComposing || getIsComposing()) return false
      // The menu follows the drawn state. Draw now, so the key acts on the
      // text the user typed last.
      view.flush()
      return store.handleKey(event.key)
    }),
    // On-screen keyboards can insert a paragraph without an `Enter` key press.
    Command.handler(enter, () => store.selectHighlighted()),
  ])
}

// Not inlined in the component: the React Compiler would read `editor.view`
// during render, before the editor is mounted.
function defineAutocompleteMenu(
  editor: TypedEditor,
  store: AutocompleteStore,
): GardState.Extension {
  const rule = new AutocompleteRule({
    regex: store.regex,
    followCursor: store.followCursor,
    onEnter: (match) => {
      const anchor = editor.view.contentDOM.querySelector(MATCH_SELECTOR)
      store.open(match, anchor ?? undefined)
    },
    onLeave: store.close,
  })
  return [defineAutocomplete(rule), defineAutocompleteKeys(store)]
}

/**
 * Connects an autocomplete store to the editor. Renders nothing.
 */
export function AutocompleteExtension({ store }: { store: AutocompleteStore }): null {
  const editor = useEditor()

  const extension = useMemo(() => defineAutocompleteMenu(editor, store), [editor, store])
  useExtension(extension)

  // A new view starts without a match, so the rule does not report a leave.
  useEffect(() => editor.onMountChange(store.close), [editor, store])

  return null
}
