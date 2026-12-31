import { buildFileIcon, getFileKind } from '../utils/file-icon.ts'
export { getFileKind } from '../utils/file-icon.ts'
import { defineMarkView, type PlainExtension } from '@prosekit/core'
import type { Mark } from '@prosekit/pm/model'
import type { EditorState } from '@prosekit/pm/state'
import type { MarkView, ViewMutationRecord } from '@prosekit/pm/view'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_CONTENT_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  FILE_VIEW_CLASS,
  FILE_VIEW_CONTENT_CLASS,
  FILE_VIEW_NAME_CLASS,
  FILE_VIEW_PREVIEW_CLASS,
  FILE_VIEW_SIZE_CLASS,
} from '../class-names.ts'
import { formatFileSize } from '../utils/format-file-size.ts'
import { guardMarkView } from '../utils/guard-mark-view.ts'

import type { MdFileAttrs } from './inline-marks.ts'
import type { MarkName } from './mark-names.ts'

/**
 * Metadata a host resolves for one file link, shown on its pill.
 */
export interface FileInfo {
  /**
   * File size in bytes, shown as a human-readable suffix (e.g. `1.4 MB`).
   */
  size?: number | undefined
}

/**
 * Resolve display metadata for a file `href`, directly or as a promise; the
 * pill renders immediately and fills the metadata in when the promise
 * settles. Return `undefined` for a file without metadata (e.g. one that no
 * longer exists). Called once per rendered pill, so the same `href` may
 * resolve repeatedly: cache in the host when resolving is expensive.
 */
export type FileInfoResolver = (
  href: string,
) => FileInfo | undefined | Promise<FileInfo | undefined>

/**
 * Options for {@link defineFileView}.
 */
export interface FileViewOptions {
  /**
   * Resolve the metadata (file size) shown on a pill. Omit to show none.
   */
  resolveFileInfo?: FileInfoResolver | undefined
}

class FileMarkView implements MarkView {
  readonly #dom: HTMLElement
  readonly #contentDOM: HTMLElement
  readonly #preview: HTMLElement
  readonly #nameElement: HTMLElement
  readonly #sizeElement: HTMLElement
  #attrs: MdFileAttrs
  #destroyed = false

  constructor(mark: Mark, options?: FileViewOptions) {
    this.#attrs = mark.attrs as MdFileAttrs

    this.#dom = document.createElement('span')
    this.#dom.className = `${FILE_VIEW_CLASS} ${ATOM_VIEW_CLASS}`

    this.#preview = document.createElement('span')
    this.#preview.className = `${FILE_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS}`
    this.#preview.contentEditable = 'false'
    this.#preview.dataset.testid = 'file-pill'
    this.#preview.dataset.fileKind = getFileKind(this.#attrs.href)
    // Tooltip fallback for a name the pill truncates with an ellipsis.
    this.#preview.title = this.#attrs.name
    this.#dom.appendChild(this.#preview)

    this.#preview.appendChild(buildFileIcon())

    this.#nameElement = document.createElement('span')
    this.#nameElement.className = FILE_VIEW_NAME_CLASS
    this.#nameElement.textContent = this.#attrs.name
    this.#preview.appendChild(this.#nameElement)

    this.#sizeElement = document.createElement('span')
    this.#sizeElement.className = FILE_VIEW_SIZE_CLASS
    this.#sizeElement.dataset.testid = 'file-pill-size'
    this.#preview.appendChild(this.#sizeElement)

    this.#contentDOM = document.createElement('span')
    this.#contentDOM.className = `${FILE_VIEW_CONTENT_CLASS} ${ATOM_VIEW_CONTENT_CLASS}`
    this.#dom.appendChild(this.#contentDOM)

    void this.#loadFileInfo(options?.resolveFileInfo)
  }

  get dom(): HTMLElement {
    return this.#dom
  }

  get contentDOM(): HTMLElement {
    return this.#contentDOM
  }

  update(mark: Mark): boolean {
    const next = mark.attrs as MdFileAttrs
    const previous = this.#attrs
    // False rebuilds the view from the constructor: a new href changes the
    // file kind and must resolve its metadata afresh.
    if (next.href !== previous.href) return false
    this.#attrs = next
    if (next.name !== previous.name) {
      this.#nameElement.textContent = next.name
      this.#preview.title = next.name
    }
    return true
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    return !this.#contentDOM.contains(mutation.target)
  }

  destroy(): void {
    this.#destroyed = true
  }

  /**
   * Fill the size slot once the host resolves it. The `href` of one view
   * instance never changes (`update` rebuilds on an href change).
   * Destruction also prevents a late result from updating the preview.
   */
  async #loadFileInfo(resolveFileInfo: FileInfoResolver | undefined): Promise<void> {
    if (!resolveFileInfo) return
    let info: FileInfo | undefined
    try {
      info = await resolveFileInfo(this.#attrs.href)
    } catch (error) {
      console.error('[meowdown] resolveFileInfo failed:', error)
      return
    }
    if (this.#destroyed || !info) return
    const { size } = info
    if (size == null || !Number.isFinite(size) || size < 0) return
    this.#sizeElement.textContent = formatFileSize(size)
  }
}

/**
 * Render a claimed file link or wiki embed (the `mdFile` mark) as an inline
 * pill: a file-kind icon, the file name, and the size once
 * `resolveFileInfo` supplies it. The pill never loads the file's content;
 * clicks are reported through `defineFileClickHandler`.
 */
export function defineFileView(
  getOptions?: (state: EditorState) => FileViewOptions,
): PlainExtension {
  return defineMarkView({
    name: 'mdFile' satisfies MarkName,
    constructor: guardMarkView((mark, view) => new FileMarkView(mark, getOptions?.(view.state))),
  }) as PlainExtension
}
