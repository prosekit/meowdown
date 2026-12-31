import type { Plot, Schema } from 'wordgard/doc'
import { KeyBinding, Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, Transaction } from 'wordgard/state'

export const isApple: boolean =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform)

export const Priority = {
  highest: GardState.prec.highest,
  high: GardState.prec.high,
  default: GardState.prec.default,
  low: GardState.prec.low,
  lowest: GardState.prec.lowest,
} as const

export type PriorityLevel = (typeof Priority)[keyof typeof Priority]

export function withPriority(
  extension: GardState.Extension,
  priority: PriorityLevel,
): GardState.Extension {
  return priority(extension)
}

export function union(
  ...extensions: ReadonlyArray<GardState.Extension | false | null | undefined>
): GardState.Extension {
  const result: GardState.Extension[] = []
  for (const ext of extensions) {
    if (ext) result.push(ext)
  }
  return result
}

export type KeymapHandler = (wg: Wordgard) => boolean | Transaction.Spec

export function defineKeymap(bindings: Record<string, KeymapHandler>): GardState.Extension {
  const result: KeyBinding[] = []
  for (const [key, handler] of Object.entries(bindings)) {
    result.push(
      KeyBinding.of({
        key,
        run: (wg) => {
          const outcome = handler(wg)
          if (typeof outcome === 'boolean') return outcome
          wg.dispatch(outcome)
          return true
        },
      }),
    )
  }
  return result
}

export interface EditorCommands {
  [name: string]: (...args: never[]) => boolean
}

export interface CreateEditorOptions {
  extension: GardState.Extension
  defaultContent?: Plot.Doc | undefined
}

export class MeowdownEditor {
  #dynamicCompartment = GardState.Compartment.define()
  #dynamicExtensions = new Map<symbol, GardState.Extension>()
  #baseExtension: GardState.Extension
  #state: GardState
  #wg: Wordgard | null = null
  #updateListeners = new Set<(state: GardState, trs: readonly Transaction[]) => void>()
  #docChangeListeners = new Set<(doc: Plot.Doc) => void>()

  readonly commands: Record<string, (...args: never[]) => boolean> = {}

  constructor(options: CreateEditorOptions) {
    this.#baseExtension = options.extension
    const config = this.#buildConfig()
    this.#state = GardState.create({
      doc: options.defaultContent,
      config,
    })
  }

  #buildConfig(): GardState.Extension {
    return [
      this.#baseExtension,
      this.#dynamicCompartment.of(Array.from(this.#dynamicExtensions.values())),
      Wordgard.updateListener.of((update) => {
        this.#state = update.state
        for (const listener of this.#updateListeners) {
          listener(update.state, update.transactions)
        }
        if (update.docChanged) {
          for (const listener of this.#docChangeListeners) {
            listener(update.state.doc)
          }
        }
      }),
    ]
  }

  get wg(): Wordgard | null {
    return this.#wg
  }

  get mounted(): boolean {
    return this.#wg != null
  }

  get state(): GardState {
    return this.#wg ? this.#wg.state : this.#state
  }

  get schema(): Schema {
    return this.state.schema
  }

  mount(place: HTMLElement): void {
    if (this.#wg) {
      this.unmount()
    }
    this.#wg = Wordgard.create({
      state: this.#state,
      parent: place,
    })
  }

  unmount(): void {
    if (!this.#wg) return
    this.#state = this.#wg.state
    this.#wg.dom.remove()
    this.#wg = null
  }

  focus(): void {
    this.#wg?.focus()
  }

  blur(): void {
    if (this.#wg && this.#wg.hasFocus) {
      this.#wg.contentDOM.blur()
    }
  }

  dispatch(trOrSpec: Transaction | Transaction.Spec): void {
    if (this.#wg) {
      this.#wg.dispatch(trOrSpec)
      this.#state = this.#wg.state
    } else {
      const tr = trOrSpec instanceof Transaction ? trOrSpec : this.#state.update(trOrSpec)
      const docChanged = tr.docChanged
      this.#state = tr.state
      for (const listener of this.#updateListeners) {
        listener(this.#state, [tr])
      }
      if (docChanged) {
        for (const listener of this.#docChangeListeners) {
          listener(this.#state.doc)
        }
      }
    }
  }

  use(extension: GardState.Extension): () => void {
    const id = Symbol()
    this.#dynamicExtensions.set(id, extension)
    this.#reconfigureDynamic()
    return () => {
      if (this.#dynamicExtensions.delete(id)) {
        this.#reconfigureDynamic()
      }
    }
  }

  #reconfigureDynamic(): void {
    const effect = this.#dynamicCompartment.reconfigure(
      Array.from(this.#dynamicExtensions.values()),
    )
    this.dispatch({ effects: effect })
  }

  onUpdate(listener: (state: GardState, trs: readonly Transaction[]) => void): () => void {
    this.#updateListeners.add(listener)
    return () => {
      this.#updateListeners.delete(listener)
    }
  }

  onDocChange(listener: (doc: Plot.Doc) => void): () => void {
    this.#docChangeListeners.add(listener)
    return () => {
      this.#docChangeListeners.delete(listener)
    }
  }

  setContent(doc: Plot.Doc): void {
    const current = this.state
    if (!this.#wg) {
      this.#state = GardState.create({
        doc,
        config: current.config,
      })
      return
    }
    this.dispatch({
      changes: { from: 0, to: current.doc.length, insert: doc.content },
      selection: (cx) => GardSelection.atStart(cx),
      annotations: Transaction.addToHistory.of(false),
    })
  }

  getDocJSON(): unknown {
    return this.state.doc.toJSON()
  }
}

export function createEditor(options: CreateEditorOptions): MeowdownEditor {
  return new MeowdownEditor(options)
}
