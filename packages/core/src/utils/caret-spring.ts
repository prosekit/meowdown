/**
 * Critically damped spring motion for the virtual caret over Web Animations API.
 *
 * A critically damped spring keeps position and velocity continuous across
 * mid-flight retargets (~30ms key repeat and reversals) and settles without
 * overshoot from rest:
 *
 *   p(t) = target + (coeffA + coeffB * t) * e^(-omega * t)
 *   v(t) = (coeffB - omega * (coeffA + coeffB * t)) * e^(-omega * t)
 *
 * On retarget from live `(p0, v0)`: `coeffA = p0 - target`,
 * `coeffB = v0 + omega * coeffA`. Sampling runs for `10 / omega` (~133ms at
 * `omega = 75`, < 0.05% residual).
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
 * left by `width * (scaleX - 1)` to pin the right edge. When `vx` crosses zero
 * mid-flight, the exact turnaround sample keeps `scaleX` at `1` at the apex.
 */

interface SpringCurve {
  readonly targetX: number
  readonly targetY: number
  readonly coeffAX: number
  readonly coeffBX: number
  readonly coeffAY: number
  readonly coeffBY: number
}

interface CaretPoint {
  readonly x: number
  readonly y: number
}

const SPRING_OMEGA = 75
const SETTLE_CYCLES = 10
const SAMPLE_DURATION_SECONDS = SETTLE_CYCLES / SPRING_OMEGA
const SAMPLE_DURATION_MS = SAMPLE_DURATION_SECONDS * 1000
const KEYFRAME_INTERVALS = 16
// Must match `.md-virtual-caret` `width` and `transform-origin: 0 50%` in `style.css`.
const CARET_WIDTH_PX = 2
const STRETCH_VELOCITY_FACTOR = 0.002
const MAX_STRETCH_SCALE = 2.25
const MAX_GLIDE_DISTANCE_PX = 350

// Snap on non-continuous geometry jumps: large moves (Cmd+Arrow), cross-line
// horizontal swings (soft line wraps), and >2x height jumps (tall image atoms).
export function shouldSnapCaret(
  deltaX: number,
  deltaY: number,
  caretHeight: number,
  previousHeight = caretHeight,
): boolean {
  if (Math.hypot(deltaX, deltaY) > MAX_GLIDE_DISTANCE_PX) return true
  const referenceHeight = Math.min(caretHeight, previousHeight)
  if (Math.abs(caretHeight - previousHeight) > referenceHeight) return true
  const sameLine = Math.abs(deltaY) <= referenceHeight * 0.5
  return !sameLine && Math.abs(deltaX) > referenceHeight * 2
}

export function evaluateSpring(curve: SpringCurve, elapsedSeconds: number) {
  const elapsed = Math.max(0, elapsedSeconds)
  const decay = Math.exp(-SPRING_OMEGA * elapsed)
  const offsetX = (curve.coeffAX + curve.coeffBX * elapsed) * decay
  const offsetY = (curve.coeffAY + curve.coeffBY * elapsed) * decay
  return {
    x: curve.targetX + offsetX,
    y: curve.targetY + offsetY,
    velocityX: curve.coeffBX * decay - SPRING_OMEGA * offsetX,
    velocityY: curve.coeffBY * decay - SPRING_OMEGA * offsetY,
  }
}

export function retargetSpring(
  from: { x: number; y: number; velocityX: number; velocityY: number },
  targetX: number,
  targetY: number,
): SpringCurve {
  const coeffAX = from.x - targetX
  const coeffAY = from.y - targetY
  return {
    targetX,
    targetY,
    coeffAX,
    coeffBX: from.velocityX + SPRING_OMEGA * coeffAX,
    coeffAY,
    coeffBY: from.velocityY + SPRING_OMEGA * coeffAY,
  }
}

function buildKeyframe(curve: SpringCurve, offset: number, stretch: boolean): Keyframe {
  const sample = evaluateSpring(curve, offset * SAMPLE_DURATION_SECONDS)
  const scaleX = stretch
    ? Math.min(MAX_STRETCH_SCALE, 1 + STRETCH_VELOCITY_FACTOR * Math.abs(sample.velocityX))
    : 1
  const translateX = sample.velocityX >= 0 ? sample.x - CARET_WIDTH_PX * (scaleX - 1) : sample.x
  const scalePart = stretch ? ` scaleX(${scaleX.toFixed(3)})` : ''
  // Keep the transform function list homogeneous so browsers interpolate without matrix decomposition.
  return {
    offset,
    transform: `translate(${translateX.toFixed(2)}px, ${sample.y.toFixed(2)}px)${scalePart}`,
  }
}

export function sampleSpringKeyframes(curve: SpringCurve, stretch: boolean) {
  const keyframes: Keyframe[] = []
  // When `vx` flips sign mid-flight, insert the analytical `vx = 0` turnaround
  // so WAAPI passes through `scaleX(1)` instead of blending across opposite edges.
  const turnOffset =
    stretch && curve.coeffBX !== 0
      ? (curve.coeffBX - SPRING_OMEGA * curve.coeffAX) /
        (SPRING_OMEGA * curve.coeffBX * SAMPLE_DURATION_SECONDS)
      : -1

  for (let i = 0; i < KEYFRAME_INTERVALS; i++) {
    const progress = i / KEYFRAME_INTERVALS
    const offset = progress * progress
    const nextProgress = (i + 1) / KEYFRAME_INTERVALS
    const nextOffset = nextProgress * nextProgress
    keyframes.push(buildKeyframe(curve, offset, stretch))
    if (turnOffset > offset + 1e-4 && turnOffset < nextOffset - 1e-4) {
      keyframes.push(buildKeyframe(curve, turnOffset, stretch))
    }
  }

  keyframes.push({
    offset: 1,
    transform: `translate(${curve.targetX}px, ${curve.targetY}px)${stretch ? ' scaleX(1)' : ''}`,
  })

  return { keyframes, durationMs: SAMPLE_DURATION_MS }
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
      if (this.#animation?.playState === 'running' && (snap || (this.#stretched && !stretch))) {
        this.#snap(x, y)
      }
      return
    }

    if (
      snap ||
      previous == null ||
      this.#reducedMotion?.matches ||
      typeof this.#element.animate !== 'function'
    ) {
      this.#snap(x, y)
      return
    }

    const { from, anchorTime } = this.#readLiveState(previous)
    const curve = retargetSpring(from, x, y)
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
      typeof active.currentTime !== 'number' ||
      !Number.isFinite(active.currentTime)
    ) {
      return { from: rest, anchorTime: undefined }
    }
    const from = evaluateSpring(this.#curve, active.currentTime / 1000)
    const timelineTime = active.timeline?.currentTime
    const anchorTime =
      active.startTime != null &&
      active.currentTime >= 0 &&
      typeof timelineTime === 'number' &&
      Number.isFinite(timelineTime)
        ? timelineTime
        : undefined
    return { from, anchorTime }
  }

  #snap(x: number, y: number): void {
    this.reset()
    this.#target = { x, y }
    this.#element.style.transform = `translate(${x}px, ${y}px)`
  }
}
