import '../style.css'

import './locator.ts'

import { formatHTML } from 'diffable-html-snapshot'
import type { Plot } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'

import type { EditorExtensionOptions } from '../extensions/extension.ts'
import { defineVirtualCaret } from '../extensions/virtual-caret.ts'
import { resetInputModalityForTest } from '../utils/input-modality.ts'

import { setupHeadlessFixture } from './headless.ts'

export { resolveWikilinkAlias } from './resolve-wikilink-alias.ts'
export { getSelectionSnapshot } from './selection-snapshot.ts'
export {
  formatSelectionSteps,
  traceKeyAt,
  traceKeySelection,
  traceShiftKeySelection,
  traceShiftWordKeySelection,
  traceWordKeySelection,
} from './caret.ts'

export interface SetupFixtureOptions {
  /**
   * Whether to mount the editor onto a real DOM container. Defaults to `true`.
   */
  mount?: boolean
  /**
   * Creation-time options for `defineEditorExtension` (e.g. `resolveFileLink`).
   */
  extensionOptions?: EditorExtensionOptions
  /**
   * The container's DOM id. Two fixtures need two ids to stay mounted at once.
   */
  containerId?: string
}

export function setupFixture({
  mount = true,
  extensionOptions,
  containerId = 'test-container',
}: SetupFixtureOptions = {}) {
  resetInputModalityForTest()
  const headless = setupHeadlessFixture(extensionOptions)
  const { editor, n, m } = headless

  let container: HTMLDivElement | undefined
  let caretLayer: HTMLDivElement | undefined

  if (mount) {
    container = getTestContainer(containerId)
    // Mirror the react host: the caret layer sits right before the editor
    // element.
    caretLayer = document.createElement('div')
    editor.mount(container)
    container.insertAdjacentElement('beforebegin', caretLayer)
    editor.use(defineVirtualCaret(caretLayer))
  }

  const dispose = () => {
    if (mount) {
      editor.unmount()
    }
    caretLayer?.remove()
    container?.remove()
  }

  const getWg = (): Wordgard => {
    if (!editor.wg) throw new Error('Editor is not mounted')
    return editor.wg
  }

  return {
    editor,
    n,
    m,

    get schema() {
      return headless.schema
    },

    get wg() {
      return getWg()
    },

    get view() {
      return getWg()
    },

    get state() {
      return headless.state
    },

    get doc() {
      return headless.doc
    },

    get dom() {
      const wg = getWg()
      wg.flush()
      return wg.contentDOM
    },

    get selectionSnapshot() {
      return headless.selectionSnapshot
    },

    get htmlSnapshot() {
      const wg = getWg()
      wg.flush()
      return formatHTML(wg.contentDOM.innerHTML)
    },

    set(doc: Plot.Doc) {
      headless.set(doc)
    },

    [Symbol.dispose]() {
      dispose()
    },
  }
}

export type Fixture = ReturnType<typeof setupFixture>

function getTestContainer(id: string): HTMLDivElement {
  const existing = document.getElementById(id)
  if (existing) existing.remove()
  const div = document.createElement('div')
  div.id = id
  document.body.appendChild(div)
  return div
}

export function pasteText(target: HTMLElement | Wordgard, text: string): void {
  const dom = target instanceof HTMLElement ? target : target.contentDOM
  const data = new DataTransfer()
  data.setData('text/plain', text)
  const event = new ClipboardEvent('paste', {
    clipboardData: data,
    bubbles: true,
    cancelable: true,
  })
  dom.dispatchEvent(event)
}

export function pasteHTML(target: HTMLElement | Wordgard, html: string, plainText = ''): void {
  const dom = target instanceof HTMLElement ? target : target.contentDOM
  const data = new DataTransfer()
  data.setData('text/html', html)
  if (plainText) data.setData('text/plain', plainText)
  const event = new ClipboardEvent('paste', {
    clipboardData: data,
    bubbles: true,
    cancelable: true,
  })
  dom.dispatchEvent(event)
}
