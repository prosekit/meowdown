import type { MatchHandlerOptions } from '@meowdown/core'

export interface AutocompleteState {
  readonly open: boolean
  readonly query: string
  /**
   * The matched text, which the popup is placed against.
   */
  readonly anchor: Element | undefined
  readonly highlighted: HTMLElement | undefined
  /**
   * Whether the list scrolls to the highlighted item. False for a highlight
   * that comes from the mouse.
   */
  readonly shouldScroll: boolean
  /**
   * Whether no item matches the query.
   */
  readonly empty: boolean
}

export type AutocompleteFilter = (value: string, query: string) => boolean

export interface AutocompleteStoreOptions {
  /**
   * The regular expression to match against the text before the cursor.
   */
  readonly regex: RegExp
  /**
   * Whether an item is shown for a query. Defaults to a substring match that
   * ignores case, spaces, and punctuation.
   */
  readonly filter?: AutocompleteFilter | undefined
  /**
   * Builds the query from the match. By default, the query is the match in
   * lower case without punctuation.
   */
  readonly buildQuery?: ((match: RegExpExecArray) => string) | undefined
  /**
   * See `AutocompleteRuleOptions.followCursor`.
   */
  readonly followCursor?: boolean | undefined
}

const CLOSED_STATE: AutocompleteState = {
  open: false,
  query: '',
  anchor: undefined,
  highlighted: undefined,
  shouldScroll: false,
  empty: true,
}

function normalizeFilterText(text: string): string {
  return text.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, '')
}

function matchSubstring(value: string, query: string): boolean {
  return normalizeFilterText(value).includes(normalizeFilterText(query))
}

function buildPlainQuery(match: RegExpExecArray): string {
  return match[0]
    .toLowerCase()
    .replaceAll(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, '')
    .replaceAll(/\s{2,}/g, ' ')
    .trim()
}

function compareElements(left: HTMLElement, right: HTMLElement): number {
  const position = left.compareDocumentPosition(right)
  return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
}

/**
 * The state of one autocomplete menu. The editor extension and the React
 * components share it, because the focus stays in the editor.
 */
export class AutocompleteStore {
  readonly regex: RegExp
  readonly followCursor: boolean
  readonly #filter: AutocompleteFilter
  readonly #buildQuery: (match: RegExpExecArray) => string
  readonly #items = new Map<HTMLElement, string>()
  readonly #listeners = new Set<VoidFunction>()
  #state: AutocompleteState = CLOSED_STATE
  #match: MatchHandlerOptions | undefined
  #itemsChanged = false

  constructor(options: AutocompleteStoreOptions) {
    this.regex = options.regex
    this.followCursor = options.followCursor ?? false
    this.#filter = options.filter ?? matchSubstring
    this.#buildQuery = options.buildQuery ?? buildPlainQuery
  }

  readonly subscribe = (listener: VoidFunction): VoidFunction => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  readonly getState = (): AutocompleteState => this.#state

  #setState(state: AutocompleteState): void {
    this.#state = state
    for (const listener of this.#listeners) listener()
  }

  isVisible(value: string): boolean {
    return this.#filter(value, this.#state.query)
  }

  #getVisibleItems(query: string): HTMLElement[] {
    return [...this.#items]
      .filter(([, value]) => this.#filter(value, query))
      .map(([element]) => element)
      .sort(compareElements)
  }

  #resetHighlight(state: AutocompleteState): void {
    const items = this.#getVisibleItems(state.query)
    this.#setState({
      ...state,
      highlighted: state.open ? items[0] : undefined,
      shouldScroll: true,
      empty: items.length === 0,
    })
  }

  /**
   * Open the menu for a match, or update the open menu.
   */
  open(match: MatchHandlerOptions, anchor: Element | undefined): void {
    this.#match = match
    const query = this.#buildQuery(match.match)
    const { open, query: previousQuery, anchor: previousAnchor } = this.#state
    if (!open || query !== previousQuery) {
      this.#resetHighlight({ ...this.#state, open: true, query, anchor })
    } else if (anchor !== previousAnchor) {
      this.#setState({ ...this.#state, anchor })
    }
  }

  readonly close = (): void => {
    this.#match = undefined
    if (this.#state.open) this.#resetHighlight(CLOSED_STATE)
  }

  /**
   * Close the menu and keep the matched text. Returns false when the menu is
   * already closed.
   */
  dismiss(): boolean {
    const match = this.#match
    if (!match) return false
    this.close()
    match.ignoreMatch()
    return true
  }

  /**
   * Close the menu and delete the matched text.
   */
  submit(): void {
    const match = this.#match
    this.close()
    match?.deleteMatch()
  }

  registerItem(element: HTMLElement, value: string): VoidFunction {
    this.#items.set(element, value)
    this.#handleItemsChange()
    return () => {
      this.#items.delete(element)
      this.#handleItemsChange()
    }
  }

  // Many items register in the same commit.
  #handleItemsChange(): void {
    if (this.#itemsChanged) return
    this.#itemsChanged = true
    queueMicrotask(() => {
      this.#itemsChanged = false
      this.#resetHighlight(this.#state)
    })
  }

  highlight(element: HTMLElement): void {
    if (!this.#state.open || this.#state.highlighted === element) return
    this.#setState({ ...this.#state, highlighted: element, shouldScroll: false })
  }

  #moveHighlight(getIndex: (current: number, count: number) => number): boolean {
    const items = this.#getVisibleItems(this.#state.query)
    if (items.length === 0) return false
    const { highlighted } = this.#state
    const current = highlighted ? items.indexOf(highlighted) : -1
    const next = items.at(getIndex(current, items.length))
    this.#setState({ ...this.#state, highlighted: next, shouldScroll: true })
    return true
  }

  selectHighlighted(): boolean {
    const { open, highlighted } = this.#state
    if (!open || !highlighted) return false
    highlighted.click()
    return true
  }

  /**
   * Handle a key press in the editor. Returns whether the menu used the key.
   */
  handleKey(key: string): boolean {
    if (!this.#state.open) return false
    switch (key) {
      case 'ArrowDown':
        return this.#moveHighlight((current, count) => (current + 1) % count)
      case 'ArrowUp':
        return this.#moveHighlight((current) => (current < 0 ? -1 : current - 1))
      case 'Home':
        return this.#moveHighlight(() => 0)
      case 'End':
        return this.#moveHighlight(() => -1)
      case 'Enter':
        return this.selectHighlighted()
      case 'Escape':
        return this.dismiss()
      default:
        return false
    }
  }
}
