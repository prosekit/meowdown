import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { getInlineRuns, isAtom, type InlineOptions } from './inline-runs.ts'
import { createHoverTracker, type MarkHoverHit, type HoverTracker } from './interactions-hover.ts'

interface Activation {
  event: MouseEvent | KeyboardEvent
  mod: boolean
}

interface PositionRange {
  from: number
  to: number
}

export interface LinkUnit {
  state: GardState
  unit: PositionRange
  text: PositionRange
  href: string
  title: string
  form: 'inline' | 'reference' | 'angle' | 'bare'
  label?: PositionRange
  dest?: PositionRange
}

export interface WikilinkHit extends PositionRange {
  target: string
}

export type LinkClickHandler = (payload: Activation & { href: string }) => void
export type WikilinkClickHandler = (payload: Activation & { target: string }) => void
export type FileClickHandler = (payload: Activation & { href: string; name: string }) => void
export type TagClickHandler = (payload: Activation & { tag: string }) => void
export type ImageClickHandler = (
  payload: Activation & { src: string; alt: string; element?: HTMLImageElement | undefined },
) => void
export type LinkHoverHandler = (hit: MarkHoverHit<LinkUnit> | undefined) => void
export type WikilinkHoverHandler = (
  hit: (WikilinkHit & { element: HTMLElement }) | undefined,
) => void

export interface InteractionOptions extends InlineOptions {
  onLinkClick?: LinkClickHandler | undefined
  onWikilinkClick?: WikilinkClickHandler | undefined
  onFileClick?: FileClickHandler | undefined
  onTagClick?: TagClickHandler | undefined
  onImageClick?: ImageClickHandler | undefined
  onLinkHover?: LinkHoverHandler | undefined
  onWikilinkHover?: WikilinkHoverHandler | undefined
  canLeaveLink?: (() => boolean) | undefined
}

export function isModEvent(event: { metaKey: boolean; ctrlKey: boolean }) {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? event.metaKey : event.ctrlKey
}

export function getLinkUnitAt(
  state: GardState,
  pos: number,
  options: InlineOptions = {},
): LinkUnit | undefined {
  const block = state.doc.resolve(pos).textblockParent
  if (!block) return
  const offset = pos - block.start
  const runs = getInlineRuns(block.node, options, state.doc)
  const links = runs.filter((run) => {
    return (
      run.mark.name === 'mdPack' &&
      run.mark.attrs.key.startsWith('link-') &&
      run.from <= offset &&
      offset <= run.to
    )
  })
  const link = links.at(-1)
  if (!link || link.mark.name !== 'mdPack') return
  const attrs = link.mark.attrs
  const unit = { from: block.start + link.from, to: block.start + link.to }
  switch (attrs.key) {
    case 'link-bare':
      return { state, form: 'bare', unit, text: unit, href: attrs.data.href, title: '' }
    case 'link-angle':
      return {
        state,
        form: 'angle',
        unit,
        text: { from: unit.from + 1, to: unit.to - 1 },
        href: attrs.data.href,
        title: '',
      }
    case 'link-reference': {
      const label = runs.find(
        (run) => run.mark.name === 'mdLinkText' && run.from >= link.from && run.to <= link.to,
      )
      const text = label ? { from: unit.from + 1, to: block.start + label.to } : unit
      return { state, form: 'reference', unit, text, ...attrs.data }
    }
    case 'link-inline': {
      const uri = runs.findLast(
        (run) => run.mark.name === 'mdLinkUri' && run.from >= link.from && run.to <= link.to,
      )
      const dest = { from: uri ? block.start + uri.from : unit.to - 1, to: unit.to - 1 }
      const label = { from: unit.from + 1, to: dest.from - 2 }
      return { state, form: 'inline', unit, text: label, label, dest, ...attrs.data }
    }
  }
}

export function findWikilinkAt(
  state: GardState,
  pos: number,
  options: InlineOptions = {},
): WikilinkHit | undefined {
  const block = state.doc.resolve(pos).textblockParent
  if (!block) return
  const offset = pos - block.start
  const run = getInlineRuns(block.node, options, state.doc).findLast(
    (run) => run.mark.name === 'mdWikilink' && run.from <= offset && offset <= run.to,
  )
  if (run?.mark.name === 'mdWikilink')
    return { from: block.start + run.from, to: block.start + run.to, target: run.mark.attrs.target }
}

function activateAtom(state: GardState, options: InteractionOptions, activation: Activation) {
  const { from, to } = state.selection
  if (from === to) return false
  const block = state.doc.resolve(from).textblockParent
  if (!block) return false
  const atom = getInlineRuns(block.node, options, state.doc).find(
    (run) => isAtom(run.mark) && run.from + block.start === from && run.to + block.start === to,
  )?.mark
  switch (atom?.name) {
    case 'mdWikilink':
      if (!options.onWikilinkClick) return false
      options.onWikilinkClick({ ...activation, target: atom.attrs.target })
      return true
    case 'mdImage':
      if (!options.onImageClick) return false
      options.onImageClick({ ...activation, src: atom.attrs.src, alt: atom.attrs.alt })
      return true
    case 'mdFile':
      if (!options.onFileClick) return false
      options.onFileClick({ ...activation, href: atom.attrs.href, name: atom.attrs.name })
      return true
    default:
      return false
  }
}

export function findTagAt(state: GardState, pos: number, options: InlineOptions = {}) {
  const block = state.doc.resolve(pos).textblockParent
  if (!block) return
  const tag = getInlineRuns(block.node, options, state.doc).find((run) => {
    return run.mark.name === 'mdTag' && block.start + run.from <= pos && pos <= block.start + run.to
  })
  if (tag)
    return {
      from: block.start + tag.from,
      to: block.start + tag.to,
      tag: block.node.textContent().slice(tag.from, tag.to).replace(/^#/, ''),
    }
}

function followLink(editor: Wordgard, event: KeyboardEvent, options: InteractionOptions) {
  if (event.key !== 'Enter' || event.shiftKey || editor.composing || event.isComposing) return false
  const { state } = editor
  const mod = isModEvent(event)
  if (activateAtom(state, options, { event, mod })) return true
  if (!mod) return false
  const pos = state.selection.head
  const hit = findTagAt(state, pos, options)
  if (hit && hit.from < pos && pos < hit.to && options.onTagClick) {
    options.onTagClick({ event, mod, tag: hit.tag })
    return true
  }
  const link = getLinkUnitAt(state, pos, options)
  if (link && options.onLinkClick && link.unit.from < pos && pos < link.unit.to) {
    options.onLinkClick({ event, mod, href: link.href })
    return true
  }
  return false
}

function activatePointer(event: MouseEvent, options: InteractionOptions) {
  if (
    !(event.target instanceof Element) ||
    event.target.closest('button,[data-post-embed],[data-resize-handle]')
  )
    return
  const element = event.target.closest<HTMLElement>(
    '[data-md-preview],[data-md-tag],[data-md-href]',
  )
  if (!element) return
  const { mdPreview, target, href, mdTag, mdHref } = element.dataset
  const mod = isModEvent(event)
  if (mdPreview === 'mdWikilink' && target != null)
    options.onWikilinkClick?.({ event, mod, target })
  else if (mdPreview === 'mdFile' && href != null)
    options.onFileClick?.({ event, mod, href, name: element.title || element.textContent })
  else if (mdPreview === 'mdImage') {
    const image = element.querySelector('img')
    if (image)
      options.onImageClick?.({
        event,
        mod,
        src: element.dataset.src ?? image.getAttribute('src') ?? '',
        alt: image.alt,
        element: image,
      })
  } else if (mdTag != null)
    options.onTagClick?.({ event, mod, tag: element.textContent.replace(/^#/, '') })
  else if (mdHref != null && options.onLinkClick) {
    event.preventDefault()
    options.onLinkClick({ event, mod, href: mdHref })
  }
}

const activeHovers = new WeakMap<Wordgard, HoverTracker>()

export function dismissLinkHover(editor: Wordgard) {
  activeHovers.get(editor)?.dismiss()
}

function connectHover(editor: Wordgard, tracker: HoverTracker, signal: AbortSignal) {
  const win = editor.dom.ownerDocument.defaultView
  win?.addEventListener('blur', tracker.handleWindowBlur, { signal })
  win?.addEventListener('pointermove', tracker.handlePointerMove, { signal, capture: true })
  editor.contentDOM.addEventListener('mouseover', (event) => tracker.handleOver(editor, event), {
    signal,
  })
  editor.contentDOM.addEventListener('mouseout', tracker.handleOut, { signal })
}

export function defineInteractions(options: InteractionOptions = {}): GardState.Extension {
  return [
    Wordgard.domEventHandler('keydown', (event, editor) => followLink(editor, event, options)),
    Wordgard.Plugin.define((editor) => {
      let controller: AbortController | undefined
      const link =
        options.onLinkHover &&
        createHoverTracker<LinkUnit>({
          selector: '[data-md-href]',
          openDelay: 300,
          closeDelay: 100,
          tap: true,
          canLeave: options.canLeaveLink,
          findPayloadAt: (state, pos) => getLinkUnitAt(state, pos, options),
          isSamePayload: (before, after) => {
            return before.href === after.href && before.title === after.title
          },
          onHoverChange: options.onLinkHover,
        })
      const wiki = createWikiHover(options)
      return {
        connect() {
          if (controller && !controller.signal.aborted) return
          controller = new AbortController()
          const { signal } = controller
          if (link) {
            activeHovers.set(editor, link)
            connectHover(editor, link, signal)
            editor.contentDOM.addEventListener('pointerdown', link.handlePointerDown, {
              signal,
              capture: true,
            })
            editor.contentDOM.addEventListener(
              'mousedown',
              (event) => {
                if (link.handleMouseDown(event)) event.stopImmediatePropagation()
              },
              { signal, capture: true },
            )
          }
          if (wiki) connectHover(editor, wiki, signal)
          editor.contentDOM.addEventListener(
            'click',
            (event) => {
              if (!link?.handleClick(editor, event)) activatePointer(event, options)
            },
            { signal, capture: true },
          )
        },
        docUpdate() {
          link?.update(editor)
          wiki?.update(editor)
        },
        disconnect() {
          controller?.abort()
          activeHovers.delete(editor)
          link?.destroy()
          wiki?.destroy()
        },
      }
    }),
  ]
}

export type WikilinkHoverHit = WikilinkHit & { element: HTMLElement }
function createWikiHover(options: InteractionOptions) {
  return (
    options.onWikilinkHover &&
    createHoverTracker<WikilinkHit>({
      selector: '[data-md-preview="mdWikilink"]',
      openDelay: 300,
      closeDelay: 100,
      tap: false,
      findPayloadAt: (state, pos) => findWikilinkAt(state, pos, options),
      isSamePayload: (before, after) => before.target === after.target,
      onHoverChange: (hit) => {
        return options.onWikilinkHover?.(
          hit
            ? {
                ...hit.payload,
                target: hit.element.dataset.target ?? hit.payload.target,
                element: hit.element,
              }
            : undefined,
        )
      },
    })
  )
}
export function defineWikilinkHoverHandler(onWikilinkHover: WikilinkHoverHandler) {
  return Wordgard.Plugin.define((editor) => {
    const tracker = createWikiHover({ onWikilinkHover })
    let controller: AbortController | undefined
    return {
      connect() {
        if (controller && !controller.signal.aborted) return
        controller = new AbortController()
        if (tracker) connectHover(editor, tracker, controller.signal)
      },
      docUpdate() {
        tracker?.update(editor)
      },
      disconnect() {
        controller?.abort()
        tracker?.destroy()
      },
    }
  })
}
