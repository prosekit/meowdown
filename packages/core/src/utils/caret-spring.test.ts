import { describe, expect, it } from 'vitest'

import { shouldSnapCaret } from '../extensions/virtual-caret.ts'

import { evaluateSpring, retargetSpring, sampleSpringKeyframes } from './caret-spring.ts'

describe('caret-spring physics', () => {
  it('moves monotonically from rest to target without overshoot', () => {
    const curve = retargetSpring({ x: 0, y: 0, velocityX: 0, velocityY: 0 }, 10, 0)
    let previousX = 0
    for (let i = 1; i <= 140; i++) {
      const sample = evaluateSpring(curve, i * 0.001)
      expect(sample.x).toBeGreaterThanOrEqual(previousX)
      expect(sample.x).toBeLessThanOrEqual(10 + 1e-6)
      previousX = sample.x
    }
    expect(evaluateSpring(curve, 0.12).x).toBeCloseTo(10, 1)
  })

  it('preserves exact position and velocity across mid-flight retargets and reversals', () => {
    let curve = retargetSpring({ x: 0, y: 0, velocityX: 0, velocityY: 0 }, 9.5, 0)
    for (let i = 2; i <= 10; i++) {
      const live = evaluateSpring(curve, 0.03)
      curve = retargetSpring(live, i * 9.5, 0)
      const restarted = evaluateSpring(curve, 0)
      expect(restarted.x).toBeCloseTo(live.x, 6)
      expect(restarted.velocityX).toBeCloseTo(live.velocityX, 6)
    }

    const beforeReverse = evaluateSpring(curve, 0.03)
    expect(beforeReverse.velocityX).toBeGreaterThan(150)

    const reversed = retargetSpring(beforeReverse, 9 * 9.5, 0)
    expect(evaluateSpring(reversed, 0).velocityX).toBeCloseTo(beforeReverse.velocityX, 6)
    expect(evaluateSpring(reversed, 0.13).x).toBeCloseTo(9 * 9.5, 1)
  })

  it('samples 16 quadratic-spaced intervals settling at the exact target', () => {
    const sampled = sampleSpringKeyframes(
      retargetSpring({ x: 0, y: 0, velocityX: 0, velocityY: 0 }, 150, 0),
      true,
    )
    expect(sampled.durationMs).toBeCloseTo(10000 / 75, 5)
    expect(sampled.keyframes.length).toBe(17)
    expect(sampled.keyframes[0].offset).toBe(0)
    expect(sampled.keyframes[sampled.keyframes.length - 1].offset).toBe(1)
    expect(sampled.keyframes[sampled.keyframes.length - 1].transform).toBe(
      'translate(150px, 0px) scaleX(1)',
    )
  })

  it('stretches only the trailing edge during fast motion and omits scaleX when disabled', () => {
    const curve = retargetSpring({ x: 12, y: 40, velocityX: 0, velocityY: 0 }, 77, 40)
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

    // Leftward travel keeps `translateX` pinned directly at `sample.x`.
    const leftward = retargetSpring({ x: 77, y: 40, velocityX: 0, velocityY: 0 }, 12, 40)
    const leftwardSampled = sampleSpringKeyframes(leftward, true)
    const leftPeakOffset = Number(leftwardSampled.keyframes[4].offset)
    const leftSample = evaluateSpring(leftward, leftPeakOffset * (10 / 75))
    expect(String(leftwardSampled.keyframes[4].transform)).toBe(
      `translate(${leftSample.x.toFixed(2)}px, 40.00px) scaleX(2.250)`,
    )

    // Mid-flight reversal inserts the analytical `vx = 0` turnaround with `scaleX(1.000)`.
    const reversed = retargetSpring({ x: 100, y: 0, velocityX: 1200, velocityY: 0 }, 0, 0)
    const reversedSampled = sampleSpringKeyframes(reversed, true)
    expect(reversedSampled.keyframes.length).toBe(18)
    expect(
      reversedSampled.keyframes.some((frame) => String(frame.transform).includes('scaleX(1.000)')),
    ).toBe(true)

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

  it('snaps on narrow and wide soft line wraps, tall height jumps, and huge jumps', () => {
    // Narrow wrap below the 350px distance cap exercises the cross-line guard directly.
    expect(shouldSnapCaret(-80, 29, 24)).toBe(true)
    expect(shouldSnapCaret(-560, 29, 24)).toBe(true)
    expect(shouldSnapCaret(500, 0, 24)).toBe(true)
    // Heading-to-body stays under a 2x ratio and glides; tall image atom snaps.
    expect(shouldSnapCaret(10, 0, 34, 24)).toBe(false)
    expect(shouldSnapCaret(10, 0, 200, 24)).toBe(true)
  })
})
