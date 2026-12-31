import { Wordgard } from 'wordgard/editor'
import { GardSelection, GardState } from 'wordgard/state'

import { textToLeaves } from './builders.ts'

export type FilePasteHandler = (file: File) => string | undefined | Promise<string | undefined>
export type FileSaveErrorHandler = (error: unknown, file: File) => void

const IMAGE_FILE_EXTENSIONS = new Set(['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'])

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

function isImageFile(file: { name: string; type?: string }): boolean {
  if (file.type?.startsWith('image/')) return true

  const extensionSeparator = file.name.lastIndexOf('.')
  if (extensionSeparator === -1) return false

  const extension = file.name.slice(extensionSeparator + 1).toLowerCase()
  return IMAGE_FILE_EXTENSIONS.has(extension)
}

/**
 * The markdown a saved file becomes: `![](destination)` for an image (a
 * `type` starting with `image/` or a recognized image filename extension), a
 * `[name](destination)` link otherwise, with `\`, `[`, and `]` escaped in the
 * name. Exported so a host command that inserts file links itself (e.g. an
 * attach-file picker) produces markdown byte-identical to a paste/drop.
 */
export function buildFileMarkdown(
  file: { name: string; type?: string | undefined },
  destination: string,
): string {
  return isImageFile(file)
    ? `![](${destination})`
    : `[${escapeLinkText(file.name)}](${destination})`
}

/**
 * The files a configured `onFilePaste` can take, in DataTransfer order.
 * Without a handler no file is taken, so the event is not consumed and the
 * browser's default handling stays in charge.
 */
function takePastedFiles(data: DataTransfer | null, options: FilePasteOptions): File[] {
  if (!data || !options.onFilePaste) return []
  return Array.from(data.files)
}

const defaultOnFileSaveError: FileSaveErrorHandler = (error) => {
  console.error('[meowdown] failed to save pasted file:', error)
}

/**
 * Escape `\`, `[`, and `]` so a filename stays inside its `[text]` label.
 */
function escapeLinkText(name: string): string {
  return name.replaceAll(/[\\[\]]/g, String.raw`\$&`)
}

async function insertSavedFiles(
  view: Wordgard,
  files: File[],
  options: FilePasteOptions,
  at?: number,
): Promise<void> {
  const { onFilePaste } = options
  if (!onFilePaste) return
  const onSaveError = options.onFileSaveError ?? defaultOnFileSaveError
  let position = at
  let insertedAny = false
  for (const file of files) {
    let saved: string | undefined
    try {
      saved = await onFilePaste(file)
    } catch (error) {
      onSaveError(error, file)
      continue
    }
    if (!saved || !view.connected) continue
    const link = buildFileMarkdown(file, saved)
    // Each link after the first starts its own line. `\n` is a soft break
    // that serializes as a literal newline, so the links round-trip one per line.
    const markdown = insertedAny ? `\n${link}` : link
    const { from, to } = position == null ? view.state.selection : { from: position, to: position }
    view.dispatch({
      changes: { from, to, insert: textToLeaves(markdown) },
      selection: position == null ? GardSelection.cursor(from + markdown.length) : undefined,
      userEvent: position == null ? 'input.paste' : 'input.drop',
    })
    insertedAny = true
    // Chain later drops after the one just inserted.
    if (position != null) position += markdown.length
  }
}

/**
 * Persist pasted/dropped files via `onFilePaste` and insert the returned
 * markdown destination: `![](src)` for an image, a `[name](src)` link for any
 * other file. Multiple files insert one link per line, in DataTransfer order.
 */
export function defineFilePaste(
  getOptions?: (state: GardState) => FilePasteOptions | undefined,
): GardState.Extension {
  const insertFiles = (
    view: Wordgard,
    data: DataTransfer | null,
    getPosition?: () => number,
  ): boolean => {
    if (!view.editable || view.state.readOnly) return false
    const currentOptions = getOptions?.(view.state) ?? {}
    const files = takePastedFiles(data, currentOptions)
    if (files.length === 0) return false
    void insertSavedFiles(view, files, currentOptions, getPosition?.())
    return true
  }
  // High precedence so the handlers run before the other paste and drop handlers.
  return GardState.prec.high([
    Wordgard.domEventHandler('paste', (event, view) => insertFiles(view, event.clipboardData)),
    Wordgard.domEventHandler('drop', (event, view) => {
      return insertFiles(view, event.dataTransfer, () => {
        return view.posAtCoords({ x: event.clientX, y: event.clientY }).pos
      })
    }),
  ])
}
