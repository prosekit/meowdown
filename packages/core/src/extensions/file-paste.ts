import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { Priority, union, withPriority } from '../editor.ts'
import { textToInlineLeaves } from '../schema/index.ts'

export type FilePasteHandler = (file: File) => string | undefined | Promise<string | undefined>
export type FileSaveErrorHandler = (error: unknown, file: File) => void

const IMAGE_FILE_EXTENSIONS = new Set(['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'])

export interface FilePasteOptions {
  onFilePaste?: FilePasteHandler | undefined
  onFileSaveError?: FileSaveErrorHandler | undefined
}

function isImageFile(file: { name: string; type?: string }): boolean {
  if (file.type?.startsWith('image/')) return true

  const extensionSeparator = file.name.lastIndexOf('.')
  if (extensionSeparator === -1) return false

  const extension = file.name.slice(extensionSeparator + 1).toLowerCase()
  return IMAGE_FILE_EXTENSIONS.has(extension)
}

export function buildFileMarkdown(
  file: { name: string; type?: string | undefined },
  destination: string,
): string {
  return isImageFile(file)
    ? `![](${destination})`
    : `[${escapeLinkText(file.name)}](${destination})`
}

function takePastedFiles(data: DataTransfer | null, options: FilePasteOptions): File[] {
  if (!data || !options.onFilePaste) return []
  return Array.from(data.files)
}

const defaultOnFileSaveError: FileSaveErrorHandler = (error) => {
  console.error('[meowdown] failed to save pasted file:', error)
}

function escapeLinkText(name: string): string {
  return name.replaceAll(/[\\[\]]/g, String.raw`\$&`)
}

async function insertSavedFiles(
  wg: Wordgard,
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
    if (!saved || !wg.dom.isConnected) continue
    const link = buildFileMarkdown(file, saved)
    const markdown = insertedAny ? `\n${link}` : link
    if (position == null) {
      const { from, to } = wg.state.selection
      wg.dispatch({
        changes: { from, to, insert: textToInlineLeaves(markdown) },
        scrollIntoView: true,
      })
    } else {
      wg.dispatch({
        changes: { from: position, to: position, insert: textToInlineLeaves(markdown) },
        scrollIntoView: true,
      })
      position += markdown.length
    }
    insertedAny = true
  }
}

export function defineFilePaste(
  getOptions?: (state: GardState) => FilePasteOptions | undefined,
): GardState.Extension {
  return withPriority(
    union(
      Wordgard.pasteHandler.of((wg, event) => {
        const currentOptions = getOptions?.(wg.state) ?? {}
        const files = takePastedFiles(event.clipboardData, currentOptions)
        if (files.length === 0) return false
        void insertSavedFiles(wg, files, currentOptions)
        return true
      }),
      Wordgard.dropHandler.of((wg, event, pos) => {
        const currentOptions = getOptions?.(wg.state) ?? {}
        const files = takePastedFiles(event.dataTransfer, currentOptions)
        if (files.length === 0) return false
        void insertSavedFiles(wg, files, currentOptions, pos)
        return true
      }),
    ),
    Priority.high,
  )
}
