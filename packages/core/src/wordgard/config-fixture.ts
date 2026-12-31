import '../style.css'

import '../testing/locator.ts'

import { mountEditor, type EditorOptions } from '../wordgard.ts'

export function configuredEditor(options: EditorOptions = {}, mounted = true) {
  const parent = document.createElement('div')
  parent.className = 'meowdown'
  if (mounted) document.body.append(parent)
  const handle = mountEditor(parent, options)
  const editor = handle.getEditor()
  return {
    handle,
    editor,
    parent,
    dom: editor.contentDOM,
    [Symbol.dispose]() {
      handle.destroy()
      parent.remove()
    },
  }
}
