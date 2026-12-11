/**
 * Critically damped spring motion for the virtual caret over Web Animations API.
 *
 * CSS transitions reset velocity on every target change, so holding an arrow
 * key (~30ms repeat) stutters and reversing direction snaps abruptly. A
 * critically damped spring keeps position and velocity continuous across
 * retargets and settles without overshoot from rest:
 *
 *   p(t) = target + (coeffA + coeffB * t) * e^(-omega * t)
 *   v(t) = (coeffB - omega * (coeffA + coeffB * t)) * e^(-omega * t)
 *
 * On retarget from live `(p0, v0)`: `coeffA = p0 - target`,
 * `coeffB = v0 + omega * coeffA`. Sampling stops at `t = 10 / omega` (< 0.05%
 * residual), so slower `--meowdown-caret-glide` values never truncate early.
 *
 * We pre-sample 16 quadratic-spaced `transform` intervals (`offset = (i/16)^2`,
 * denser near `t = 0` where acceleration peaks) and play them with plain
 * `easing: 'linear'`. This avoids WebKit's 60Hz `rAF` cap and Core Animation's
 * main-thread fallback for multi-stop CSS `linear()`, running on the compositor
 * up to 120Hz while supporting independent 2D velocity and horizontal stretch.
 *
 * `style.transform` holds the snapped endpoint while WAAPI plays with
 * `fill: 'none'`. Mid-flight retargets read `animation.currentTime` analytically
 * (no transform readback) and anchor `startTime` to `timeline.currentTime` so
 * the next vsync advances immediately instead of repeating the previous frame.
 *
 * Trailing-edge `scaleX` widens the bar with `|vx|` to bridge inter-frame gaps
 * on fast repeat, then returns to `1` at rest. With `transform-origin: 0 50%`,
 * leftward travel pins the left edge and rightward travel shifts `translateX`
 * left by `width * (scaleX - 1)` to pin the right edge. Stretch disables when
 * `data-tail` is visible. Keep `.md-virtual-caret` `width` (`2px`),
 * `transform-origin` (`0 50%`), `transition-property: none`, and
 * `transition-duration: var(--meowdown-caret-glide)` in
 * `packages/core/src/style.css` in sync with the constants below.
 */

interface SpringCurve {
  readonly targetX: number
  readonly targetY: number
  readonly coeffAX: number
  readonly coeffBX: number
  readonly coeffAY: number
  readonly coeffBY: number
  readonly omega: number
}

interface CaretPoint {
  readonly x: number
  readonly y: number
}

const DEFAULT_GLIDE_MS = 80
const BASE_OMEGA = 60
const SETTLE_CYCLES = 10
const KEYFRAME_INTERVALS = 16
// Must match `.md-virtual-caret` `width` and `transform-origin: 0 50%` in `style.css`.
const CARET_WIDTH_PX = 2
const STRETCH_VELOCITY_FACTOR = 0.0025
const MAX_STRETCH_SCALE = 2.25

const CSS_TIME_PATTERN = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(ms|s)?$/i

export function evaluateSpring(curve: SpringCurve, elapsedSeconds: number) {
  const elapsed = Math.max(0, elapsedSeconds)
  const decay = Math.exp(-curve.omega * elapsed)
  const offsetX = (curve.coeffAX + curve.coeffBX * elapsed) * decay
  const offsetY = (curve.coeffAY + curve.coeffBY * elapsed) * decay
  return {
    x: curve.targetX + offsetX,
    y: curve.targetY + offsetY,
    velocityX: curve.coeffBX * decay - curve.omega * offsetX,
    velocityY: curve.coeffBY * decay - curve.omega * offsetY,
  }
}

export function retargetSpring(
  from: { x: number; y: number; velocityX: number; velocityY: number },
  targetX: number,
  targetY: number,
  glideMs: number,
): SpringCurve {
  const omega = BASE_OMEGA * (DEFAULT_GLIDE_MS / Math.max(glideMs, 1))
  const coeffAX = from.x - targetX
  const coeffAY = from.y - targetY
  return {
    targetX,
    targetY,
    coeffAX,
    coeffBX: from.velocityX + omega * coeffAX,
    coeffAY,
    coeffBY: from.velocityY + omega * coeffAY,
    omega,
  }
}

export function sampleSpringKeyframes(curve: SpringCurve, stretch: boolean) {
  const durationSeconds = SETTLE_CYCLES / curve.omega
  const keyframes: Keyframe[] = []

  for (let i = 0; i < KEYFRAME_INTERVALS; i++) {
    const progress = i / KEYFRAME_INTERVALS
    const offset = progress * progress
    const sample = evaluateSpring(curve, offset * durationSeconds)
    const scaleX = stretch
      ? Math.min(MAX_STRETCH_SCALE, 1 + STRETCH_VELOCITY_FACTOR * Math.abs(sample.velocityX))
      : 1
    const translateX = sample.velocityX >= 0 ? sample.x - CARET_WIDTH_PX * (scaleX - 1) : sample.x
    const scalePart = stretch ? ` scaleX(${scaleX.toFixed(3)})` : ''
    // Keep the transform function list homogeneous so browsers interpolate without matrix decomposition.
    keyframes.push({
      offset,
      transform: `translate(${translateX.toFixed(2)}px, ${sample.y.toFixed(2)}px)${scalePart}`,
    })
  }

  keyframes.push({
    offset: 1,
    transform: `translate(${curve.targetX}px, ${curve.targetY}px)${stretch ? ' scaleX(1)' : ''}`,
  })

  return { keyframes, durationMs: durationSeconds * 1000 }
}

export function parseCssTimeMs(rawValue: string): number {
  const firstValue = rawValue.split(',')[0]?.trim() ?? ''
  const match = CSS_TIME_PATTERN.exec(firstValue)
  if (match == null) return DEFAULT_GLIDE_MS
  const numeric = Number.parseFloat(match[1])
  if (!Number.isFinite(numeric) || numeric <= 0) return 0
  return match[2]?.toLowerCase() === 's' ? numeric * 1000 : numeric
}

export class CaretMotion {
  readonly #element: HTMLElement
  readonly #reducedMotion: MediaQueryList | undefined
  #target: CaretPoint | undefined
  #curve: SpringCurve | undefined
  #animation: Animation | undefined
  #stretched = false

  constructor(element: HTMLElement) {
    this.#element = element
    this.#reducedMotion = element.ownerDocument.defaultView?.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    )
  }

  reset(): void {
    this.#animation?.cancel()
    this.#animation = undefined
    this.#curve = undefined
    this.#target = undefined
    this.#stretched = false
  }

  move(x: number, y: number, snap: boolean, stretch: boolean): void {
    const previous = this.#target
    if (previous != null && x === previous.x && y === previous.y) {
      if (this.#animation?.playState === 'running' && this.#stretched && !stretch) {
        this.#snap(x, y)
      }
      return
    }

    if (snap || previous == null || typeof this.#element.animate !== 'function') {
      this.#snap(x, y)
      return
    }

    const glideMs = this.#readGlideDurationMs()
    if (glideMs <= 0) {
      this.#snap(x, y)
      return
    }

    const { from, anchorTime } = this.#readLiveState(previous)
    const curve = retargetSpring(from, x, y, glideMs)
    const { keyframes, durationMs } = sampleSpringKeyframes(curve, stretch)

    this.#animation?.cancel()
    this.#element.style.transform = `translate(${x}px, ${y}px)`
    const animation = this.#element.animate(keyframes, { duration: durationMs, easing: 'linear' })
    if (anchorTime != null) animation.startTime = anchorTime

    this.#target = { x, y }
    this.#curve = curve
    this.#animation = animation
    this.#stretched = stretch
  }

  #readLiveState(fallback: CaretPoint) {
    const active = this.#animation
    const rest = { x: fallback.x, y: fallback.y, velocityX: 0, velocityY: 0 }
    if (
      active?.playState !== 'running' ||
      this.#curve == null ||
      typeof active.currentTime !== 'number'
    ) {
      return { from: rest, anchorTime: undefined }
    }
    const from = evaluateSpring(this.#curve, active.currentTime / 1000)
    const timelineTime = active.timeline?.currentTime
    const anchorTime =
      active.startTime != null && typeof timelineTime === 'number' && Number.isFinite(timelineTime)
        ? timelineTime
        : undefined
    return { from, anchorTime }
  }

  #snap(x: number, y: number): void {
    this.reset()
    this.#target = { x, y }
    this.#element.style.transform = `translate(${x}px, ${y}px)`
  }

  #readGlideDurationMs(): number {
    if (this.#reducedMotion?.matches) return 0
    const viewWindow = this.#element.ownerDocument.defaultView
    if (viewWindow == null) return 0
    const raw = viewWindow.getComputedStyle(this.#element).transitionDuration
    return parseCssTimeMs(raw)
  }
}
