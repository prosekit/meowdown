import { Leaf } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardState, GardSelection } from 'wordgard/state'

import { buildFileMarkdown } from '../utils/file-markdown.ts'

export type FilePasteHandler = (file: File) => string | undefined | Promise<string | undefined>
export type FileSaveErrorHandler = (error: unknown, file: File) => void

/**
 * Options for {@link defineFilePaste}.
 */
export interface FilePasteOptions {
  /**
   * Persist a pasted/dropped file and return its markdown destination, or
   * `undefined` to decline (nothing is inserted, but the event is consumed).
   * An image (`image/*` MIME type or a recognized image filename extension)
   * inserts `![](src)`; any other file inserts a `[name](src)` link.
   */
  onFilePaste?: FilePasteHandler | undefined
  /**
   * Called when persisting a pasted/dropped file throws. Defaults to `console.error`.
   */
  onFileSaveError?: FileSaveErrorHandler | undefined
}

export { buildFileMarkdown }

export async function insertSavedFiles(
  editor: Wordgard,
  files: readonly File[],
  options: FilePasteOptions,
  position?: number,
) {
  if (!options.onFilePaste || editor.state.readOnly) return
  let prefix = ''
  for (const file of files) {
    let destination: string | undefined
    try {
      destination = await options.onFilePaste(file)
    } catch (error) {
      if (options.onFileSaveError) options.onFileSaveError(error, file)
      else console.error('[meowdown] failed to save pasted file:', error)
      continue
    }
    if (!editor.dom.isConnected || editor.state.readOnly) return
    if (!destination) continue
    const text = prefix + buildFileMarkdown(file, destination)
    const node = Leaf.text(text)
    if (position == null) {
      const { selection } = editor.state
      editor.dispatch({
        changes: selection.replaceWith(node),
        selection: (_context, changes) => GardSelection.cursor(changes.mapPos(selection.from, 1)),
      })
    } else {
      const from = Math.min(position, editor.state.doc.length)
      editor.dispatch({ changes: { correct: { from, insert: [node] } } })
      position = from + text.length
    }
    prefix = '\n'
  }
}

export function defineFilePaste(options: FilePasteOptions): GardState.Extension {
  return GardState.prec.high([
    Wordgard.domEventHandler('paste', (event, editor) => {
      const files = Array.from(event.clipboardData?.files ?? [])
      if (!options.onFilePaste || files.length === 0 || editor.state.readOnly) return false
      void insertSavedFiles(editor, files, options)
      return true
    }),
    Wordgard.domEventHandler('drop', (event, editor) => {
      const files = Array.from(event.dataTransfer?.files ?? [])
      if (!options.onFilePaste || files.length === 0 || editor.state.readOnly) return false
      const position = editor.posAtCoords({ x: event.clientX, y: event.clientY })?.pos
      void insertSavedFiles(editor, files, options, position)
      return true
    }),
  ])
}
