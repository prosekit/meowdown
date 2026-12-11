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

const CSS_TIME_PATTERN = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(ms|s)?$/i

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
  const milliseconds = match[2]?.toLowerCase() === 's' ? numeric * 1000 : numeric
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return 0
  return milliseconds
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

    /**
     * FIXME:
     *
     * let's remove --meowdown-caret-glide
     *
     * Also notice that I've changed your changeset to a simpler version. Maybe you need to change the "patch" to "minor" because removing --meowdown-caret-glide is a breaking change.
     *
     * reasons:
     *

     # Virtual Caret Glide: Switch from CSS Variable to `EditorConfig` Boolean

     ## Background

     In `prosekit/meowdown#802`, the virtual caret moved from a CSS `transition` to a critically damped spring driven by Web Animations (`element.animate`). Right now, `CaretMotion` reads `--meowdown-caret-glide` via `getComputedStyle` and `parseCssTimeMs` on every move to scale spring stiffness (`omega = 60 * (80 / glideMs)`).

     ## Why Remove `--meowdown-caret-glide`

     - **Only used as a boolean toggle**: Across both `meowdown` and `reflect-open`, the variable is only ever `80ms` (enabled) or `0ms` (disabled). Neither repo configures custom durations.
     - **Misleading time semantics**: With a spring, `80ms` does not equal the animation duration (sampled duration is `10 / omega`, ~167 ms at `omega = 60`).
     - **Unnecessary runtime cost and edge cases**: Reading `getComputedStyle` on every caret move adds overhead, and `parseCssTimeMs` cannot resolve CSS expressions like `calc(0ms)`.

     ## Chosen API Design: `EditorConfig.caretGlide`

     1. **`@meowdown/core`**
        - Add `caretGlide?: boolean` (default `true`) to `EditorConfig`, matching existing behavior toggles (`embedPaste`, `linkPaste`, `bulletAfterHeading`, `substitution`).
        - Do not add `caretGlide` to `refreshKeys`; changes take effect on the next caret move without dispatching a refresh transaction or remounting `VirtualCaretView`.
        - In `VirtualCaretView.#showCaret`, read `getEditorConfig(this.#view.state).caretGlide ?? true` and pass snap state directly to `CaretMotion.move`.
        - Remove `--meowdown-caret-glide` from `packages/core/src/style.css`.
        - Remove `parseCssTimeMs` and `getComputedStyle` from `packages/core/src/utils/caret-spring.ts`, and use a fixed `omega` constant.
     2. **`@meowdown/react`**
        - Stop setting inline `{ '--meowdown-caret-glide': '0ms' }` on the wrapper `<div>` in `MarkdownEditor`.
        - Pass `caretGlide` through the editor `config` object (`EditorExtensions` -> `updateEditorConfig`).
     3. **Tests & Downstream**
        - Update assertions that currently inspect `--meowdown-caret-glide`:
          - `meowdown`: `packages/react/src/components/editor.test.tsx`
          - `reflect-open`: `apps/web/src/editor/note-editor.test.tsx` (`NoteEditor` already passes `caretGlide={smoothCaretAnimation}`, so app code needs no change).
        - Future extensibility: `caretGlide?: boolean` can later widen to `boolean | 'snappy' | 'smooth'` without breaking existing callers.

     ## Fixed Spring Speed Candidates (`omega`)

     Increasing `omega` speeds up single-step settlement and reduces steady-state key-repeat lag (`2 / omega`), while slightly increasing velocity ripple during 30 ms key repeat (still $C^1$ continuous).

     | `omega` (s⁻¹) | Single-step $T_{50}$ | Single-step $T_{90}$ | 9.5 px settle (< 0.5 px) | Steady-state lag (`2 / omega`) | Sampled duration (`10 / omega`) | Feel |
     | --- | --- | --- | --- | --- | --- | --- |
     | `60` (current) | 28.0 ms | 64.8 ms | 78.1 ms | 33.3 ms (~1.1 chars) | 167 ms | Soft, slight trailing feel |
     | **`75` (recommended balanced)** | **22.4 ms** | **51.9 ms** | **62.5 ms** | **26.7 ms (< 1 char)** | **133 ms** | **Crisper, smooth glide, sub-character lag** |
     | **`85` (recommended snappy)** | **19.7 ms** | **45.8 ms** | **55.1 ms** | **23.5 ms (~0.75 chars)** | **118 ms** | **Near 20 ms direct-manipulation feel** |
     | `100` (fast) | 16.8 ms | 38.9 ms | 46.9 ms | 20.0 ms (~0.63 chars) | 100 ms | Very fast, less smoothing on 30 ms repeat |

     Note: Single-step peak velocity scales linearly with `omega` ($v_{\max} = \frac{\omega}{e}\Delta x$). If using `85` or `100`, consider tuning `STRETCH_VELOCITY_FACTOR` from `0.0025` down to `~0.002` if single-step stretch looks too pronounced.

     *
     *
     */

    const raw = viewWindow.getComputedStyle(this.#element).transitionDuration
    return parseCssTimeMs(raw)
  }
}
