import type { Plot } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardState, Transaction, type GardSelection } from 'wordgard/state'

import { CONTENT_CLASS } from '../class-names.ts'
import { getNodeBuilders, type NodeBuilders } from '../extensions/builders.ts'
import { installNativeGeometry } from '../extensions/native-geometry.ts'
import { getDocBoundary } from '../extensions/select-doc-boundary.ts'

import type { CommandAction, CommandActions, CommandCreator, EditorCommand } from './command.ts'

/**
 * Registers named command creators. `Editor.commands` exposes them.
 */
export const commandFacet: GardState.Facet<
  Record<string, CommandCreator>,
  Record<string, CommandCreator>
> = /* @__PURE__ */ GardState.Facet.define<
  Record<string, CommandCreator>,
  Record<string, CommandCreator>
>({
  combine: (inputs) => Object.assign({}, ...inputs.toReversed()) as Record<string, CommandCreator>,
})

/**
 * Register named commands.
 */
export function defineCommands(creators: Record<string, CommandCreator>): GardState.Extension {
  return commandFacet.of(creators)
}

export interface EditorOptions {
  /**
   * The extension that the editor starts with.
   */
  extension: GardState.Extension
  /**
   * The initial document. Defaults to one empty paragraph.
   */
  defaultDoc?: Plot.Doc | undefined
  /**
   * The initial selection. Defaults to the start of the document.
   */
  defaultSelection?: GardSelection | undefined
}

type UpdateHandler = (state: GardState, transactions: readonly Transaction[]) => void

const viewClass = /* @__PURE__ */ Wordgard.contentAttributes.of({
  class: `ProseMirror ${CONTENT_CLASS}`,
})

/**
 * An editor that works with or without a DOM. `mount` attaches it to an element.
 */
export class Editor<
  Creators extends Record<string, CommandCreator> = Record<string, CommandCreator>,
> {
  #state: GardState
  #view: Wordgard | undefined
  #place: HTMLElement | undefined
  readonly #extension: GardState.Extension
  readonly #updateHandlers = new Set<UpdateHandler>()
  readonly #mountHandlers = new Set<VoidFunction>()
  readonly #used = new Map<GardState.Compartment, GardState.Extension>()

  /**
   * Node builders for the editor's schema.
   */
  readonly nodes: NodeBuilders = getNodeBuilders()

  /**
   * The registered commands.
   */
  readonly commands: CommandActions<Creators>

  constructor(options: EditorOptions) {
    this.#extension = [options.extension, viewClass]
    this.#state = this.#createState(options.defaultDoc, options.defaultSelection)
    this.commands = this.#createCommandProxy()
  }

  #createState(doc: Plot.Doc | undefined, selection: GardSelection | undefined): GardState {
    return GardState.create({
      doc: doc ?? this.nodes.doc(),
      selection: selection ?? ((context) => getDocBoundary(context, -1)),
      config: [
        this.#extension,
        [...this.#used].map(([compartment, extension]) => compartment.of(extension)),
      ],
    })
  }

  #createCommandProxy(): CommandActions<Creators> {
    const actions = new Map<string, CommandAction<never[]>>()
    return new Proxy({} as CommandActions<Creators>, {
      get: (_target, name: string) => {
        let action = actions.get(name)
        if (action) return action
        const run = (args: never[], dryRun: boolean): boolean => {
          const creator = this.state.facet(commandFacet)[name]
          if (!creator) throw new Error(`[meowdown] Unknown command: ${name}`)
          const command = creator(...args)
          return dryRun ? this.canExec(command) : this.exec(command)
        }
        action = Object.assign((...args: never[]) => run(args, false), {
          canExec: (...args: never[]) => run(args, true),
        })
        actions.set(name, action)
        return action
      },
    })
  }

  /**
   * Whether the editor is attached to an element.
   */
  get mounted(): boolean {
    return this.#view != null
  }

  /**
   * The Wordgard view. Throws when the editor is not mounted.
   */
  get view(): Wordgard {
    if (!this.#view) throw new Error('[meowdown] The editor is not mounted')
    return this.#view
  }

  get state(): GardState {
    return this.#view?.state ?? this.#state
  }

  get doc(): Plot.Doc {
    return this.state.doc
  }

  get focused(): boolean {
    return this.#view?.hasFocus ?? false
  }

  /**
   * Apply a transaction to the view, or to the state when the editor has no view.
   */
  readonly dispatch = (transaction: Transaction | Transaction.Spec): void => {
    if (this.#view) {
      this.#view.dispatch(transaction)
      return
    }
    const first = 'startState' in transaction ? transaction : this.#state.update(transaction)
    const transactions = Transaction.append(first)
    this.#state = transactions[transactions.length - 1].state
    this.#emitUpdate(transactions)
  }

  #emitUpdate(transactions: readonly Transaction[]): void {
    for (const handler of this.#updateHandlers) handler(this.state, transactions)
  }

  /**
   * Call `handler` after every state change. Returns a function that stops it.
   */
  onUpdate(handler: UpdateHandler): VoidFunction {
    this.#updateHandlers.add(handler)
    return () => this.#updateHandlers.delete(handler)
  }

  /**
   * Call `handler` after every mount and unmount. Returns a function that stops it.
   */
  onMountChange(handler: VoidFunction): VoidFunction {
    this.#mountHandlers.add(handler)
    return () => this.#mountHandlers.delete(handler)
  }

  /**
   * Attach the editor to `place`. `null` or `undefined` detaches it.
   */
  readonly mount = (place: HTMLElement | null | undefined): void => {
    if (place == null) {
      this.unmount()
      return
    }
    if (this.#place === place) return
    this.unmount()
    this.#place = place
    this.#view = Wordgard.create({
      state: this.#state,
      parent: place,
      config: undefined,
    })
    installNativeGeometry(this.#view)
    this.#bindView(this.#view)
    for (const handler of this.#mountHandlers) handler()
  }

  #bindView(view: Wordgard): void {
    view.dispatch({
      effects: GardState.appendConfig.of(
        Wordgard.transactionListener.of((transactions, source) => {
          if (source === this.#view) this.#emitUpdate(transactions)
        }),
      ),
    })
  }

  readonly unmount = (): void => {
    const view = this.#view
    if (!view) return
    this.#state = view.state
    this.#view = undefined
    this.#place = undefined
    view.dom.remove()
    for (const handler of this.#mountHandlers) handler()
  }

  /**
   * Add an extension. Returns a function that removes it.
   */
  use(extension: GardState.Extension): VoidFunction {
    const compartment = GardState.Compartment.define()
    this.#used.set(compartment, extension)
    this.dispatch({ effects: GardState.appendConfig.of(compartment.of(extension)) })
    return () => {
      if (!this.#used.delete(compartment)) return
      this.dispatch({ effects: compartment.reconfigure([]) })
    }
  }

  /**
   * Replace the document. The undo history resets. The extensions added with `use` stay.
   */
  setDoc(doc: Plot.Doc, selection?: GardSelection): void {
    const state = this.#createState(doc, selection)
    if (this.#view) {
      const place = this.#place
      const focused = this.focused
      this.unmount()
      this.#state = state
      this.mount(place)
      if (focused) this.focus()
    } else {
      this.#state = state
    }
    this.#emitUpdate([])
  }

  exec(command: EditorCommand): boolean {
    return command(this.state, this.dispatch, this.#view)
  }

  canExec(command: EditorCommand): boolean {
    return command(this.state, undefined, this.#view)
  }

  focus(): void {
    const view = this.#view
    if (!view) return
    // The browser focuses the content only after the view draws it as editable.
    if (view.editable && view.contentDOM.contentEditable !== 'true') view.flush()
    view.focus()
  }

  blur(): void {
    this.#view?.contentDOM.blur()
  }
}

/**
 * Create an editor.
 */
export function createEditor<
  Creators extends Record<string, CommandCreator> = Record<string, CommandCreator>,
>(options: EditorOptions): Editor<Creators> {
  return new Editor<Creators>(options)
}
