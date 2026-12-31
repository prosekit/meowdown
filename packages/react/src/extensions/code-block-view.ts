import {
  getNodeBuilders,
  isNodeOfType,
  type CodeBlockAttrs,
  type TypedEditor,
} from '@meowdown/core'
import type { ComponentType } from 'react'
import { Elt, type Plot } from 'wordgard/doc'
import { Decoration, Widget, type Wordgard } from 'wordgard/editor'
import { GardState, type Transaction } from 'wordgard/state'

import styles from '../components/code-block-view.module.css'
import { CodeBlockView } from '../components/code-block-view.tsx'

import { defineCodeBlockMenuKeymap } from './block-menu.ts'

/**
 * The props of a component that renders the UI of a code block, below the
 * source. The editor itself renders the source in a `pre` element.
 */
export interface CodeBlockViewProps {
  view: Wordgard
  /**
   * The code block node.
   */
  node: Plot
  /**
   * The language of the code block, or an empty string.
   */
  language: string
  /**
   * The text of the code block.
   */
  code: string
  /**
   * Whether the code block is selected as a whole.
   */
  selected: boolean
  /**
   * Whether the selection anchor is in the code.
   */
  caretInside: boolean
  /**
   * Change some attributes of the code block.
   */
  setAttrs: (attrs: Partial<CodeBlockAttrs>) => void
  /**
   * The position before the code block, or `undefined` after its deletion.
   */
  getPos: () => number | undefined
  /**
   * Hide or show the source. Call it in a layout effect, and show the source
   * again in the cleanup function.
   */
  setSourceHidden: (hidden: boolean) => void
}

/**
 * A component that renders the UI of a code block.
 */
export type CodeBlockViewComponent = ComponentType<CodeBlockViewProps>

let identityCount = 0

/**
 * The identity of one code block in one editor. It stays the same while the
 * text, the attributes, or the position of the code block change.
 */
export class CodeBlockIdentity {
  readonly key: string = `code-block-${++identityCount}`
  #container: HTMLElement | undefined

  /**
   * The element that holds the rendered component. It moves along when the
   * editor draws the code block again.
   */
  get container(): HTMLElement {
    this.#container ??= document.createElement('div')
    return this.#container
  }
}

interface CodeBlocks {
  /**
   * The same array while no code block appears or disappears.
   */
  readonly identities: readonly CodeBlockIdentity[]
  /**
   * The position before each code block, in document order.
   */
  readonly positions: ReadonlyMap<CodeBlockIdentity, number>
}

function collectNewCodeBlocks(
  doc: Plot.Doc,
  from: number,
  to: number,
  identityByPosition: Map<number, CodeBlockIdentity>,
): void {
  doc.iterate(from, to, (node, position) => {
    if (!node.isPlot) return false
    if (isNodeOfType(node, 'codeBlock') && !identityByPosition.has(position)) {
      identityByPosition.set(position, new CodeBlockIdentity())
    }
    return !node.isTextblock
  })
}

function createCodeBlocks(
  identityByPosition: ReadonlyMap<number, CodeBlockIdentity>,
  previous?: CodeBlocks,
): CodeBlocks {
  const positions = new Map(
    [...identityByPosition]
      .sort(([left], [right]) => left - right)
      .map(([position, identity]) => [identity, position]),
  )
  const isSame =
    previous?.identities.length === positions.size &&
    previous.identities.every((identity) => positions.has(identity))
  return { identities: isSame ? previous.identities : [...positions.keys()], positions }
}

function updateCodeBlocks(value: CodeBlocks, transaction: Transaction): CodeBlocks {
  if (!transaction.docChanged) return value
  const { changes, newDoc } = transaction
  const identityByPosition = new Map<number, CodeBlockIdentity>()
  for (const [identity, previousPosition] of value.positions) {
    // When a deletion maps two code blocks to one position, the later one is
    // the one that still exists, so it wins.
    const position = changes.mapPos(previousPosition, 1)
    const node = position < newDoc.contentLength ? newDoc.nodeAt(position) : undefined
    if (node && isNodeOfType(node, 'codeBlock')) identityByPosition.set(position, identity)
  }
  changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
    collectNewCodeBlocks(newDoc, fromB, toB, identityByPosition)
  })
  return createCodeBlocks(identityByPosition, value)
}

const codeBlocksField: GardState.Field<CodeBlocks> = /* @__PURE__ */ GardState.Field.define({
  name: 'meowdown-code-block-view',
  create: (state) => {
    const identityByPosition = new Map<number, CodeBlockIdentity>()
    collectNewCodeBlocks(state.doc, 0, state.doc.contentLength, identityByPosition)
    return createCodeBlocks(identityByPosition)
  },
  update: updateCodeBlocks,
})

const componentFacet: GardState.Facet<CodeBlockViewComponent> =
  /* @__PURE__ */ GardState.Facet.define<CodeBlockViewComponent>({
    name: 'meowdown-code-block-view-component',
  })

const noIdentities: readonly CodeBlockIdentity[] = []

/**
 * The code blocks to render. Empty while the editor is not mounted.
 */
export function getCodeBlockIdentities(editor: TypedEditor): readonly CodeBlockIdentity[] {
  if (!editor.mounted) return noIdentities
  return editor.state.field(codeBlocksField, false)?.identities ?? noIdentities
}

/**
 * The component that `defineCodeBlockView` registered.
 */
export function getCodeBlockViewComponent(editor: TypedEditor): CodeBlockViewComponent | undefined {
  return editor.state.facet(componentFacet).at(0)
}

/**
 * The position before a code block.
 */
export function getCodeBlockPosition(
  state: GardState,
  identity: CodeBlockIdentity,
): number | undefined {
  return state.field(codeBlocksField, false)?.positions.get(identity)
}

const viewBySlot = new WeakMap<Element | Text, Wordgard>()
const pendingViews = new WeakSet<Wordgard>()

function placeContainers(view: Wordgard): void {
  const positions = view.state.field(codeBlocksField, false)?.positions
  if (!positions || !view.dom.isConnected) return
  for (const [identity, position] of positions) {
    const slot = view.nodeDOM(position)?.lastElementChild
    if (slot && viewBySlot.has(slot) && identity.container.parentNode !== slot) {
      slot.replaceChildren(identity.container)
    }
  }
}

/**
 * The editor draws a slot in every code block. After a draw that created or
 * reused a slot, each container goes to the slot of its own code block.
 */
const slotWidget = /* @__PURE__ */ Widget.create({
  render: (_value, view) => {
    const slot = document.createElement('div')
    viewBySlot.set(slot, view)
    return slot
  },
  connect: (_value, slot) => {
    const view = viewBySlot.get(slot)
    if (!view || pendingViews.has(view)) return
    pendingViews.add(view)
    // Positions cannot be read during a draw. A microtask still runs before
    // the browser paints.
    queueMicrotask(() => {
      pendingViews.delete(view)
      placeContainers(view)
    })
  },
  propagateEvent: (event) => {
    return !(event.target instanceof Element && event.target.closest('button, input'))
  },
})

function createCodeBlockShape(tag: Plot.Tag): Decoration.Shape {
  const { language } = tag.param as CodeBlockAttrs
  const pre = Elt.mk(
    'pre',
    {
      'data-language': language ?? '',
      'data-scroll-x': 'true',
      spellcheck: 'false',
      autocorrect: 'off',
      autocapitalize: 'off',
      writingsuggestions: 'false',
    },
    [Elt.mk('code', [0])],
  )
  return Elt.mk('div', { class: styles.Root, 'data-code-block': '', 'data-testid': 'code-block' }, [
    pre,
    slotWidget,
  ])
}

/**
 * Render every code block with a React component. `CodeBlockViews` must be in
 * the React tree of the editor.
 */
export function defineCodeBlockView(
  component: CodeBlockViewComponent = CodeBlockView,
): GardState.Extension {
  return [
    componentFacet.of(component),
    codeBlocksField,
    Decoration.Tag.shape(getNodeBuilders().codeBlock().type, createCodeBlockShape, { atom: false }),
    defineCodeBlockMenuKeymap(),
  ]
}
