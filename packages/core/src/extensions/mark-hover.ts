import { isElementLike } from '@ocavue/utils'
import { Wordgard } from 'wordgard/editor'
import { GardState } from 'wordgard/state'

import { union } from '../editor.ts'

export interface MarkHoverHit<Payload, Element = HTMLElement> {
  payload: Payload
  element: Element
}

export interface HoverTracker {
  readonly handleOver: (wg: Wordgard, event: MouseEvent) => void
  readonly handleOut: (event: MouseEvent) => void
  readonly handlePointerDown: (event: PointerEvent) => void
  readonly handleMouseDown: (event: MouseEvent) => boolean
  readonly handleClick: (wg: Wordgard, event: MouseEvent) => boolean
  readonly update: (wg: Wordgard) => void
  readonly dismiss: () => void
  readonly handleWindowBlur: () => void
  readonly handlePointerMove: () => void
  readonly destroy: () => void
}

export interface MarkHoverConfig<Payload> {
  field: GardState.Field<HoverTracker | null>
  selector: string
  findPayloadAt: (state: GardState, pos: number) => Payload | undefined
  findPayloadForElement?: (wg: Wordgard, element: HTMLElement) => Payload | undefined
  isSamePayload: (previous: Payload, next: Payload) => boolean
  onHoverChange: (hit: MarkHoverHit<Payload> | undefined) => void
  openDelay: number
  closeDelay: number
  tap: boolean
  canLeave?: () => boolean
}

export type HoverPhase<Payload, Element> =
  | { readonly kind: 'idle' }
  | { readonly kind: 'pending'; readonly element: Element }
  | { readonly kind: 'active'; readonly hit: MarkHoverHit<Payload, Element> }
  | { readonly kind: 'leaving'; readonly hit: MarkHoverHit<Payload, Element> }
  | { readonly kind: 'dismissed'; readonly element: Element }

export type HoverInput<Payload, Element> =
  | {
      readonly type: 'over'
      readonly element: Element
      readonly resolve: () => Payload | undefined
    }
  | { readonly type: 'out'; readonly isWithin: (element: Element) => boolean }
  | { readonly type: 'open-elapsed'; readonly resolve: (element: Element) => Payload | undefined }
  | { readonly type: 'close-elapsed'; readonly canLeave: boolean }
  | { readonly type: 'tap'; readonly element: Element; readonly resolve: () => Payload | undefined }
  | {
      readonly type: 'update'
      readonly isAttached: (element: Element) => boolean
      readonly resolve: (element: Element) => Payload | undefined
      readonly isSamePayload: (previous: Payload, next: Payload) => boolean
    }
  | { readonly type: 'dismiss' }
  | { readonly type: 'reset' }

const IDLE = { kind: 'idle' } as const

function getHit<Payload, Element>(
  phase: HoverPhase<Payload, Element>,
): MarkHoverHit<Payload, Element> | undefined {
  return phase.kind === 'active' || phase.kind === 'leaving' ? phase.hit : undefined
}

function getPointerElement<Payload, Element>(
  phase: HoverPhase<Payload, Element>,
): Element | undefined {
  switch (phase.kind) {
    case 'pending':
    case 'dismissed':
      return phase.element
    case 'active':
      return phase.hit.element
    default:
      return undefined
  }
}

function transitionOver<Payload, Element>(
  phase: HoverPhase<Payload, Element>,
  input: Extract<HoverInput<Payload, Element>, { type: 'over' }>,
): HoverPhase<Payload, Element> | undefined {
  const { element } = input
  switch (phase.kind) {
    case 'idle':
    case 'pending':
    case 'dismissed':
      if (phase.kind !== 'idle' && element === phase.element) return
      return input.resolve() == null ? undefined : { kind: 'pending', element }
    case 'active':
    case 'leaving': {
      if (element === phase.hit.element) return { kind: 'active', hit: phase.hit }
      const payload = input.resolve()
      return payload == null ? undefined : { kind: 'active', hit: { payload, element } }
    }
  }
}

export function transitionHover<Payload, Element>(
  phase: HoverPhase<Payload, Element>,
  input: HoverInput<Payload, Element>,
): HoverPhase<Payload, Element> | undefined {
  switch (input.type) {
    case 'over':
      return transitionOver(phase, input)
    case 'out': {
      const element = getPointerElement(phase)
      if (element == null || input.isWithin(element)) return
      return phase.kind === 'active' ? { kind: 'leaving', hit: phase.hit } : IDLE
    }
    case 'open-elapsed': {
      if (phase.kind !== 'pending') return
      const { element } = phase
      const payload = input.resolve(element)
      return payload == null ? IDLE : { kind: 'active', hit: { payload, element } }
    }
    case 'close-elapsed':
      if (phase.kind !== 'leaving') return
      return input.canLeave ? IDLE : phase
    case 'tap': {
      const payload = input.resolve()
      return payload == null
        ? undefined
        : { kind: 'active', hit: { payload, element: input.element } }
    }
    case 'update': {
      if (phase.kind === 'dismissed') return input.isAttached(phase.element) ? undefined : IDLE
      const hit = getHit(phase)
      if (!hit) return
      const payload = input.resolve(hit.element)
      return payload != null && input.isSamePayload(hit.payload, payload) ? undefined : IDLE
    }
    case 'dismiss':
      switch (phase.kind) {
        case 'pending':
          return { kind: 'dismissed', element: phase.element }
        case 'active':
          return { kind: 'dismissed', element: phase.hit.element }
        case 'leaving':
          return IDLE
        default:
          return undefined
      }
    case 'reset':
      return IDLE
  }
}

function posForElement(wg: Wordgard, element: HTMLElement): number | undefined {
  const rect = element.getClientRects()[0] ?? element.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return undefined
  return wg.posAtCoords({
    x: rect.left + Math.min(2, rect.width / 2),
    y: rect.top + rect.height / 2,
  }).pos
}

function createHoverTracker<Payload>(config: MarkHoverConfig<Payload>): HoverTracker {
  const { openDelay, closeDelay } = config

  let phase: HoverPhase<Payload, HTMLElement> = IDLE
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastPointerType = ''
  let isAwaitingPointerMove = false

  const findClosestMark = (target: EventTarget | null): HTMLElement | null => {
    return isElementLike(target) ? target.closest<HTMLElement>(config.selector) : null
  }

  const findPayloadForElement = (
    wg: Wordgard,
    element: HTMLElement,
    event?: MouseEvent,
  ): Payload | undefined => {
    if (config.findPayloadForElement) {
      return config.findPayloadForElement(wg, element)
    }
    const pos = event
      ? wg.posAtCoords({ x: event.clientX, y: event.clientY }).pos
      : posForElement(wg, element)
    return pos != null ? config.findPayloadAt(wg.state, pos) : undefined
  }

  const send = (input: HoverInput<Payload, HTMLElement>, wg?: Wordgard): void => {
    const next = transitionHover(phase, input)
    if (!next) return
    clearTimeout(timer)
    const previousHit = getHit(phase)
    phase = next
    if (next.kind === 'pending' && wg) timer = setTimeout(finishOpen, openDelay, wg)
    if (next.kind === 'leaving') timer = setTimeout(finishLeave, closeDelay)
    const hit = getHit(next)
    if (hit?.element !== previousHit?.element) config.onHoverChange(hit)
  }

  const finishOpen = (wg: Wordgard): void => {
    send({
      type: 'open-elapsed',
      resolve: (element) => {
        return element.isConnected ? findPayloadForElement(wg, element) : undefined
      },
    })
  }

  const finishLeave = (): void => {
    send({ type: 'close-elapsed', canLeave: config.canLeave?.() !== false })
  }

  const handleWindowBlur = (): void => {
    isAwaitingPointerMove = true
    send({ type: 'reset' })
  }

  const handlePointerMove = (): void => {
    isAwaitingPointerMove = false
  }

  const handleOver = (wg: Wordgard, event: MouseEvent): void => {
    if (isAwaitingPointerMove) return
    const element = findClosestMark(event.target)
    if (!element || !wg.dom.contains(element)) return
    send({ type: 'over', element, resolve: () => findPayloadForElement(wg, element, event) }, wg)
  }

  const handleOut = (event: MouseEvent): void => {
    const related = event.relatedTarget
    send({
      type: 'out',
      isWithin: (element) => related instanceof Node && element.contains(related),
    })
  }

  const handlePointerDown = (event: PointerEvent): void => {
    lastPointerType = event.pointerType
  }

  const handleMouseDown = (event: MouseEvent): boolean => {
    if (lastPointerType !== 'touch' || !findClosestMark(event.target)) return false
    event.preventDefault()
    return true
  }

  const handleClick = (wg: Wordgard, event: MouseEvent): boolean => {
    if (lastPointerType !== 'touch') return false
    const element = findClosestMark(event.target)
    if (!element || !wg.dom.contains(element)) {
      send({ type: 'reset' })
      return false
    }
    event.preventDefault()
    send({ type: 'tap', element, resolve: () => findPayloadForElement(wg, element, event) })
    return true
  }

  const update = (wg: Wordgard): void => {
    send({
      type: 'update',
      isAttached: (element) => wg.dom.contains(element),
      resolve: (element) => {
        return element.isConnected && wg.dom.contains(element)
          ? findPayloadForElement(wg, element)
          : undefined
      },
      isSamePayload: config.isSamePayload,
    })
  }

  return {
    handleOver,
    handleOut,
    handlePointerDown,
    handleMouseDown,
    handleClick,
    update,
    dismiss: () => send({ type: 'dismiss' }),
    handleWindowBlur,
    handlePointerMove,
    destroy: () => send({ type: 'reset' }),
  }
}

export function defineHoverField(name: string): GardState.Field<HoverTracker | null> {
  return GardState.Field.define<HoverTracker | null>({
    name,
    create: () => null,
    update: (value) => value,
  })
}

export function defineMarkHoverHandler<Payload>(
  config: MarkHoverConfig<Payload>,
): GardState.Extension {
  const { field } = config

  return union(
    field.init(() => createHoverTracker(config)),
    Wordgard.domEventHandler('mouseover', (event, wg) => {
      wg.state.field(field, false)?.handleOver(wg, event)
      return false
    }),
    Wordgard.domEventHandler('mouseout', (event, wg) => {
      wg.state.field(field, false)?.handleOut(event)
      return false
    }),
    config.tap &&
      Wordgard.domEventHandler('pointerdown', (event, wg) => {
        wg.state.field(field, false)?.handlePointerDown(event)
        return false
      }),
    config.tap &&
      Wordgard.domEventHandler('mousedown', (event, wg) => {
        return wg.state.field(field, false)?.handleMouseDown(event) ?? false
      }),
    config.tap &&
      Wordgard.domEventHandler('click', (event, wg) => {
        return wg.state.field(field, false)?.handleClick(wg, event) ?? false
      }),
    Wordgard.Plugin.define((wg) => {
      const tracker = wg.state.field(field, false)
      const controller = new AbortController()
      const { signal } = controller
      const ownerWindow = wg.dom.ownerDocument.defaultView
      ownerWindow?.addEventListener('blur', () => tracker?.handleWindowBlur(), { signal })
      ownerWindow?.addEventListener('pointermove', () => tracker?.handlePointerMove(), {
        capture: true,
        signal,
      })
      const cleanup = () => {
        controller.abort()
        tracker?.destroy()
      }
      return {
        update: (update) => tracker?.update(update.editor),
        disconnect: cleanup,
        remove: cleanup,
      }
    }),
  )
}
