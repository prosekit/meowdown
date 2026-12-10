/**
 * Critically damped spring motion for the virtual caret, rendered through
 * multi-keyframe Web Animations API (`element.animate`).
 *
 * Why not a CSS transition:
 * CSS transitions drop the current velocity whenever a new target arrives.
 * An `ease-out` curve also launches at a steep initial slope (4x average speed
 * for `cubic-bezier(0.25, 1, 0.5, 1)`). When the user holds an arrow key on
 * macOS (30ms repeat), each tick interrupts the curve and resets velocity to
 * the peak slope, creating a visible stutter instead of a smooth glide.
 * Reversing direction mid-flight flips velocity instantaneously.
 *
 * Why a critically damped spring (damping ratio zeta = 1):
 * A second-order spring preserves both position and velocity (`C1` continuity)
 * across every retarget and settles without overshoot from rest. Under steady
 * key repeat, it acts as a low-pass filter that merges discrete 30ms repeats
 * into a smooth cruise with constant tracking lag `2 / omega` (~30ms, under
 * one character). Reversing direction brakes over less than 1px (~7ms) and
 * turns back smoothly. Short steps use a stiffer spring (`SHORT_STEP_OMEGA`)
 * for snappy single-character taps; longer word jumps use a softer spring
 * (`LONG_STEP_OMEGA`) so the eye can track the move without strobing.
 *
 * Why multi-keyframe WAAPI with plain `easing: 'linear'`:
 * A `requestAnimationFrame` spring loop caps at 60fps in WebKit
 * (`PreferPageRenderingUpdatesNear60FPSEnabled`), and Core Animation rejects
 * CSS `linear()` curves that carry control points. Pre-sampling the closed-form
 * spring solution into 20 non-uniform `transform` keyframes with plain
 * `easing: 'linear'` runs entirely on the GPU compositor at 120Hz across
 * WebKit, Blink, and Gecko with zero main-thread work per frame.
 *
 * How retargeting works with zero layout reads:
 * The caller writes the device-pixel-snapped endpoint to `style.transform` and
 * plays the WAAPI animation with `fill: 'none'`, so finished animations leave
 * no retained effect. When a new target arrives mid-flight, we read
 * `animation.currentTime` (a pure timeline property, no reflow), evaluate the
 * exact analytical curve at that elapsed time to recover `(x, y, vx, vy)`,
 * and sample a fresh curve from that live state.
 *
 * Why trailing-edge micro-stretch:
 * At 30ms key repeat (~317px/s), a rigid 2px bar travels more than its own
 * width per frame, leaving empty inter-frame gaps that read as ghosting.
 * Scaling width by `min(2.25, 1 + 0.0025 * |vx|)` with `transform-origin: 0 50%`
 * keeps the leading edge pinned to `x(t)` while extending only the trailing
 * edge to bridge the gap. At rest `scaleX` returns to 1 (exact 2px bar).
 * Stretch turns off when a typing-affinity tail (`data-tail`) is shown so the
 * horizontal foot is never distorted.
 *
 * When we snap instead of gliding (`shouldSkipCaretGlide`):
 * Pointer clicks, reappearing carets, layout reflows with unchanged selection,
 * soft line wraps, opposite-direction focus-mode syntax reveals, and jumps
 * over `MAX_GLIDE_DISTANCE_PX` skip the animation and reset velocity to zero.
 */

export interface CaretSpringState {
  readonly targetX: number
  readonly targetY: number
  readonly coeffAX: number
  readonly coeffBX: number
  readonly coeffAY: number
  readonly coeffBY: number
  readonly omega: number
}

export interface CaretSpringSample {
  readonly x: number
  readonly y: number
  readonly velocityX: number
  readonly velocityY: number
}

export interface CaretGlideContext {
  readonly previousX: number
  readonly previousY: number
  readonly nextX: number
  readonly nextY: number
  readonly caretHeight: number
  readonly previousHead: number | undefined
  readonly nextHead: number
  readonly isFocusMode: boolean
  readonly isRtl: boolean
}

const DEFAULT_GLIDE_MS = 80
const SHORT_STEP_OMEGA = 68
const LONG_STEP_OMEGA = 48
const SHORT_STEP_PX = 24
const LONG_STEP_PX = 150
const KEYFRAME_COUNT = 20
const TIME_CURVE_EXPONENT = 1.4
const SETTLE_THRESHOLD_PX = 0.08
const MAX_DURATION_MS = 220
const LINE_WRAP_HORIZONTAL_PX = 120
const MAX_GLIDE_DISTANCE_PX = 350
const CARET_WIDTH_PX = 2
const STRETCH_VELOCITY_FACTOR = 0.0025
const MAX_STRETCH_SCALE = 2.25

const CSS_TIME_PATTERN = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(ms|s)?$/i

export function createRestingCaretSpring(x: number, y: number): CaretSpringState {
  return {
    targetX: x,
    targetY: y,
    coeffAX: 0,
    coeffBX: 0,
    coeffAY: 0,
    coeffBY: 0,
    omega: SHORT_STEP_OMEGA,
  }
}

export function evaluateCaretSpring(
  state: CaretSpringState,
  elapsedSeconds: number,
): CaretSpringSample {
  const elapsed = Math.max(0, elapsedSeconds)
  const decay = Math.exp(-state.omega * elapsed)
  const offsetX = (state.coeffAX + state.coeffBX * elapsed) * decay
  const offsetY = (state.coeffAY + state.coeffBY * elapsed) * decay
  const velocityX =
    (state.coeffBX - state.omega * (state.coeffAX + state.coeffBX * elapsed)) * decay
  const velocityY =
    (state.coeffBY - state.omega * (state.coeffAY + state.coeffBY * elapsed)) * decay
  return {
    x: state.targetX + offsetX,
    y: state.targetY + offsetY,
    velocityX,
    velocityY,
  }
}

export function computeCaretSpringOmega(distancePx: number, glideMs: number): number {
  const blend = Math.max(
    0,
    Math.min(1, (distancePx - SHORT_STEP_PX) / (LONG_STEP_PX - SHORT_STEP_PX)),
  )
  const baseOmega = SHORT_STEP_OMEGA + (LONG_STEP_OMEGA - SHORT_STEP_OMEGA) * blend
  return baseOmega * (DEFAULT_GLIDE_MS / glideMs)
}

export function retargetCaretSpring(
  previous: CaretSpringState,
  elapsedSeconds: number,
  targetX: number,
  targetY: number,
  glideMs: number,
): CaretSpringState {
  const current = evaluateCaretSpring(previous, elapsedSeconds)
  const stepDistance = Math.hypot(targetX - previous.targetX, targetY - previous.targetY)
  const omega = computeCaretSpringOmega(stepDistance, glideMs)
  const coeffAX = current.x - targetX
  const coeffAY = current.y - targetY
  return {
    targetX,
    targetY,
    coeffAX,
    coeffBX: current.velocityX + omega * coeffAX,
    coeffAY,
    coeffBY: current.velocityY + omega * coeffAY,
    omega,
  }
}

export function sampleCaretKeyframes(
  state: CaretSpringState,
  microStretch = true,
): {
  keyframes: Keyframe[]
  durationMs: number
} {
  const maxOffset = Math.max(
    Math.hypot(state.coeffAX, state.coeffAY),
    Math.hypot(state.coeffBX, state.coeffBY) / state.omega,
  )
  // Solve `(1 + omega * t) * exp(-omega * t) <= SETTLE_THRESHOLD_PX / maxOffset`
  // conservatively so the final keyframe lands within 0.08px of the exact curve.
  const targetRatio = Math.min(0.5, SETTLE_THRESHOLD_PX / Math.max(maxOffset, 1))
  const dimensionlessTime = Math.max(4.5, -Math.log(targetRatio) + 2.2)
  const durationSeconds = Math.min(MAX_DURATION_MS / 1000, dimensionlessTime / state.omega)
  const keyframes: Keyframe[] = []

  for (let i = 0; i <= KEYFRAME_COUNT; i++) {
    const progress = i / KEYFRAME_COUNT
    const offset = progress ** TIME_CURVE_EXPONENT
    const isFinal = i === KEYFRAME_COUNT
    const sample = isFinal
      ? { x: state.targetX, y: state.targetY, velocityX: 0, velocityY: 0 }
      : evaluateCaretSpring(state, offset * durationSeconds)

    if (!microStretch) {
      const xText = isFinal ? String(sample.x) : sample.x.toFixed(2)
      const yText = isFinal ? String(sample.y) : sample.y.toFixed(2)
      keyframes.push({
        offset,
        transform: `translate(${xText}px, ${yText}px)`,
      })
      continue
    }

    const scaleX = isFinal
      ? 1
      : Math.min(MAX_STRETCH_SCALE, 1 + STRETCH_VELOCITY_FACTOR * Math.abs(sample.velocityX))
    const extraWidth = CARET_WIDTH_PX * (scaleX - 1)
    const trailingX = sample.velocityX >= 0 ? sample.x - extraWidth : sample.x
    const xText = isFinal ? String(trailingX) : trailingX.toFixed(2)
    const yText = isFinal ? String(sample.y) : sample.y.toFixed(2)
    const scaleText = isFinal ? '1' : scaleX.toFixed(3)
    // Keep the transform function list homogeneous across every keyframe so
    // browsers interpolate directly without matrix decomposition.
    keyframes.push({
      offset,
      transform: `translate(${xText}px, ${yText}px) scaleX(${scaleText})`,
    })
  }

  return { keyframes, durationMs: durationSeconds * 1000 }
}

export function shouldSkipCaretGlide(context: CaretGlideContext): boolean {
  const deltaX = context.nextX - context.previousX
  const deltaY = context.nextY - context.previousY
  const distance = Math.hypot(deltaX, deltaY)
  if (distance > MAX_GLIDE_DISTANCE_PX) return true

  // Selection stayed put: a resize or reflow shifted the paragraph, not user travel.
  if (context.previousHead != null && context.nextHead === context.previousHead) return true

  const sameLine = Math.abs(deltaY) <= context.caretHeight * 0.5
  // Soft line wrap moves vertically across a line and swings horizontally back to the margin.
  if (!sameLine && Math.abs(deltaX) > LINE_WRAP_HORIZONTAL_PX) return true

  // In focus mode, revealing or hiding inline syntax shifts the line in place.
  // If that shift pushes the caret opposite to logical travel, snap with the text.
  if (
    sameLine &&
    context.isFocusMode &&
    !context.isRtl &&
    context.previousHead != null &&
    Math.abs(deltaX) > 1
  ) {
    const headDirection = Math.sign(context.nextHead - context.previousHead)
    if (headDirection !== 0 && Math.sign(deltaX) === -headDirection) return true
  }

  return false
}

export function parseCssTimeMs(rawValue: string): number {
  const trimmed = rawValue.trim()
  if (trimmed === '') return DEFAULT_GLIDE_MS
  const match = CSS_TIME_PATTERN.exec(trimmed)
  if (match == null) return DEFAULT_GLIDE_MS
  const numeric = Number.parseFloat(match[1])
  if (!Number.isFinite(numeric) || numeric <= 0) return 0
  return match[2]?.toLowerCase() === 's' ? numeric * 1000 : numeric
}
