import { describe, expect, it } from 'vitest'

import { shouldSnapCaret } from '../extensions/virtual-caret.ts'

import {
  evaluateSpring,
  parseCssTimeMs,
  retargetSpring,
  sampleSpringKeyframes,
} from './caret-spring.ts'

describe('caret-spring physics', () => {
  it('moves monotonically from rest to target without overshoot', () => {
    const curve = retargetSpring({ x: 0, y: 0, velocityX: 0, velocityY: 0 }, 10, 0, 80)
    let previousX = 0
    for (let i = 1; i <= 150; i++) {
      const sample = evaluateSpring(curve, i * 0.001)
      expect(sample.x).toBeGreaterThanOrEqual(previousX)
      expect(sample.x).toBeLessThanOrEqual(10 + 1e-6)
      previousX = sample.x
    }
    expect(evaluateSpring(curve, 0.14).x).toBeCloseTo(10, 1)
  })

  it('preserves exact position and velocity across mid-flight retargets and reversals', () => {
    let curve = retargetSpring({ x: 0, y: 0, velocityX: 0, velocityY: 0 }, 9.5, 0, 80)
    for (let i = 2; i <= 10; i++) {
      const live = evaluateSpring(curve, 0.03)
      curve = retargetSpring(live, i * 9.5, 0, 80)
      const restarted = evaluateSpring(curve, 0)
      expect(restarted.x).toBeCloseTo(live.x, 6)
      expect(restarted.velocityX).toBeCloseTo(live.velocityX, 6)
    }

    const beforeReverse = evaluateSpring(curve, 0.03)
    expect(beforeReverse.velocityX).toBeGreaterThan(150)

    const reversed = retargetSpring(beforeReverse, 9 * 9.5, 0, 80)
    expect(evaluateSpring(reversed, 0).velocityX).toBeCloseTo(beforeReverse.velocityX, 6)
    expect(evaluateSpring(reversed, 0.16).x).toBeCloseTo(9 * 9.5, 1)
  })

  it('scales duration proportionally with glideMs without truncating slow glides', () => {
    const fast = sampleSpringKeyframes(
      retargetSpring({ x: 0, y: 0, velocityX: 0, velocityY: 0 }, 150, 0, 80),
      true,
    )
    const slow = sampleSpringKeyframes(
      retargetSpring({ x: 0, y: 0, velocityX: 0, velocityY: 0 }, 150, 0, 240),
      true,
    )
    expect(slow.durationMs).toBeCloseTo(fast.durationMs * 3, 5)
    expect(fast.keyframes.length).toBe(17)
    expect(fast.keyframes[0].offset).toBe(0)
    expect(fast.keyframes[fast.keyframes.length - 1].offset).toBe(1)
    expect(fast.keyframes[fast.keyframes.length - 1].transform).toBe(
      'translate(150px, 0px) scaleX(1)',
    )
  })

  it('stretches only the trailing edge during fast motion and omits scaleX when disabled', () => {
    const curve = retargetSpring({ x: 12, y: 40, velocityX: 0, velocityY: 0 }, 77, 40, 80)
    const stretched = sampleSpringKeyframes(curve, true)
    const peakTransform = String(stretched.keyframes[4].transform)
    const match =
      /translate\((-?\d+(?:\.\d*)?)px, (-?\d+(?:\.\d*)?)px\) scaleX\((\d+(?:\.\d*)?)\)/.exec(
        peakTransform,
      )
    expect(match).not.toBeNull()
    const scaleX = Number.parseFloat(match?.[3] ?? '0')
    expect(scaleX).toBeGreaterThan(1.2)
    expect(scaleX).toBeLessThanOrEqual(2.25)

    const rigid = sampleSpringKeyframes(curve, false)
    expect(rigid.keyframes[rigid.keyframes.length - 1].transform).toBe('translate(77px, 40px)')
    expect(String(rigid.keyframes[4].transform)).not.toContain('scaleX')
  })
})

describe('shouldSnapCaret', () => {
  it('glides for horizontal steps, word jumps, and near-vertical line moves', () => {
    expect(shouldSnapCaret(10, 0, 24)).toBe(false)
    expect(shouldSnapCaret(70, 0, 24)).toBe(false)
    expect(shouldSnapCaret(8, 29, 24)).toBe(false)
    expect(shouldSnapCaret(24, 29, 24)).toBe(false)
  })

  it('snaps on narrow and wide soft line wraps and huge jumps', () => {
    // Narrow wrap below the 350px distance cap exercises the cross-line guard directly.
    expect(shouldSnapCaret(-80, 29, 24)).toBe(true)
    expect(shouldSnapCaret(-560, 29, 24)).toBe(true)
    expect(shouldSnapCaret(500, 0, 24)).toBe(true)
  })
})

describe('parseCssTimeMs', () => {
  it('parses ms, s, scientific notation, comma lists, zero, and empty values', () => {
    expect(parseCssTimeMs('80ms')).toBe(80)
    expect(parseCssTimeMs('0.08s')).toBe(80)
    expect(parseCssTimeMs('0.12s, 0.2s')).toBe(120)
    expect(parseCssTimeMs('1e-5s')).toBeCloseTo(0.01, 6)
    expect(parseCssTimeMs('0s')).toBe(0)
    expect(parseCssTimeMs('0ms')).toBe(0)
    expect(parseCssTimeMs('0')).toBe(0)
    expect(parseCssTimeMs('')).toBe(80)
    expect(parseCssTimeMs('invalid')).toBe(80)
  })
})
