import { describe, expect, it } from 'vitest'

import {
  computeCaretSpringOmega,
  createRestingCaretSpring,
  evaluateCaretSpring,
  parseCssTimeMs,
  retargetCaretSpring,
  sampleCaretKeyframes,
  shouldSkipCaretGlide,
} from './caret-spring.ts'

describe('caret-spring physics', () => {
  it('moves monotonically from rest to target without overshoot', () => {
    const start = createRestingCaretSpring(0, 0)
    const moving = retargetCaretSpring(start, 0, 10, 0, 80)
    let previousX = 0
    for (let i = 1; i <= 150; i++) {
      const sample = evaluateCaretSpring(moving, i * 0.001)
      expect(sample.x).toBeGreaterThanOrEqual(previousX)
      expect(sample.x).toBeLessThanOrEqual(10 + 1e-6)
      previousX = sample.x
    }
    expect(evaluateCaretSpring(moving, 0.12).x).toBeCloseTo(10, 1)
  })

  it('preserves exact position and velocity across mid-flight retargets', () => {
    let spring = createRestingCaretSpring(0, 0)
    spring = retargetCaretSpring(spring, 0, 10, 0, 80)

    const beforeSecond = evaluateCaretSpring(spring, 0.03)
    expect(beforeSecond.velocityX).toBeGreaterThan(100)

    const retargeted = retargetCaretSpring(spring, 0.03, 20, 0, 80)
    const afterSecond = evaluateCaretSpring(retargeted, 0)

    expect(afterSecond.x).toBeCloseTo(beforeSecond.x, 6)
    expect(afterSecond.velocityX).toBeCloseTo(beforeSecond.velocityX, 6)
  })

  it('keeps velocity continuous on a direction reversal', () => {
    let spring = createRestingCaretSpring(0, 0)
    for (let i = 1; i <= 10; i++) {
      spring = retargetCaretSpring(spring, 0.03, i * 9.5, 0, 80)
    }
    const beforeReverse = evaluateCaretSpring(spring, 0.03)
    const reversed = retargetCaretSpring(spring, 0.03, 9 * 9.5, 0, 80)
    const rightAfterReverse = evaluateCaretSpring(reversed, 0)

    expect(rightAfterReverse.velocityX).toBeCloseTo(beforeReverse.velocityX, 6)
    expect(evaluateCaretSpring(reversed, 0.12).x).toBeCloseTo(9 * 9.5, 1)
  })

  it('lowers stiffness for longer word jumps and scales with glideMs', () => {
    const shortOmega = computeCaretSpringOmega(10, 80)
    const longOmega = computeCaretSpringOmega(150, 80)
    expect(shortOmega).toBeGreaterThan(longOmega)
    expect(computeCaretSpringOmega(10, 160)).toBeCloseTo(shortOmega / 2, 6)
  })

  it('samples keyframes with trailing-edge micro-stretch and settles at scaleX(1)', () => {
    const start = createRestingCaretSpring(12, 40)
    const spring = retargetCaretSpring(start, 0, 77, 40, 80)
    const { keyframes, durationMs } = sampleCaretKeyframes(spring, true)

    expect(keyframes.length).toBe(21)
    expect(keyframes[0].offset).toBe(0)
    expect(keyframes[keyframes.length - 1].offset).toBe(1)
    expect(keyframes[keyframes.length - 1].transform).toBe('translate(77px, 40px) scaleX(1)')
    expect(durationMs).toBeGreaterThan(60)
    expect(durationMs).toBeLessThanOrEqual(220)

    const peakTransform = String(keyframes[4].transform)
    const match =
      /translate\((-?\d+(?:\.\d*)?)px, (-?\d+(?:\.\d*)?)px\) scaleX\((\d+(?:\.\d*)?)\)/.exec(
        peakTransform,
      )
    expect(match).not.toBeNull()
    const scaleX = Number.parseFloat(match?.[3] ?? '0')
    expect(scaleX).toBeGreaterThan(1.2)
    expect(scaleX).toBeLessThanOrEqual(2.25)
  })

  it('omits scaleX when micro-stretch is disabled', () => {
    const start = createRestingCaretSpring(12, 40)
    const spring = retargetCaretSpring(start, 0, 77, 40, 80)
    const { keyframes } = sampleCaretKeyframes(spring, false)
    expect(keyframes[keyframes.length - 1].transform).toBe('translate(77px, 40px)')
    expect(String(keyframes[4].transform)).not.toContain('scaleX')
  })
})

describe('shouldSkipCaretGlide', () => {
  const base = {
    previousX: 100,
    previousY: 20,
    nextX: 110,
    nextY: 20,
    caretHeight: 24,
    previousHead: 10,
    nextHead: 11,
    isFocusMode: true,
    isRtl: false,
  }

  it('glides for normal horizontal steps and word jumps', () => {
    expect(shouldSkipCaretGlide(base)).toBe(false)
    expect(shouldSkipCaretGlide({ ...base, nextX: 170, nextHead: 17 })).toBe(false)
  })

  it('skips when layout reflows without a selection change', () => {
    expect(shouldSkipCaretGlide({ ...base, nextHead: 10 })).toBe(true)
  })

  it('skips across soft line wraps', () => {
    expect(shouldSkipCaretGlide({ ...base, previousX: 600, nextX: 40, nextY: 49 })).toBe(true)
  })

  it('skips when focus-mode syntax expansion shifts opposite to travel', () => {
    expect(
      shouldSkipCaretGlide({
        ...base,
        previousHead: 20,
        nextHead: 19,
        previousX: 200,
        nextX: 230,
      }),
    ).toBe(true)
  })

  it('does not apply the opposite-direction check in RTL documents', () => {
    expect(
      shouldSkipCaretGlide({
        ...base,
        previousHead: 20,
        nextHead: 19,
        previousX: 200,
        nextX: 230,
        isRtl: true,
      }),
    ).toBe(false)
  })

  it('skips huge jumps such as Cmd+Arrow to line edges', () => {
    expect(shouldSkipCaretGlide({ ...base, previousX: 20, nextX: 520, nextHead: 80 })).toBe(true)
  })
})

describe('parseCssTimeMs', () => {
  it('parses ms, s, zero, and empty values', () => {
    expect(parseCssTimeMs('80ms')).toBe(80)
    expect(parseCssTimeMs('0.12s')).toBe(120)
    expect(parseCssTimeMs('0ms')).toBe(0)
    expect(parseCssTimeMs('0')).toBe(0)
    expect(parseCssTimeMs('')).toBe(80)
    expect(parseCssTimeMs('invalid')).toBe(80)
  })
})
