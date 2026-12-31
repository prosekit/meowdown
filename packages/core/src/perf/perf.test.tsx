import { describe, expect, it } from 'vitest'
import { commands } from 'vitest/browser'

import { ENGINE } from './adapter.ts'
import { measureSize, type SizeResult } from './measure.ts'

const TIMEOUT_MS = 30 * 60_000
const OUTPUT_FILE = './src/perf/perf-output.json'

declare global {
  interface ImportMeta {
    readonly env: Record<string, string | undefined>
  }
}

// A comma-separated list of document sizes. The test runs only when it is set.
const sizeList = import.meta.env.VITE_PERF_SIZES

function getLoadRuns(size: number): number {
  return size > 10_000 ? 3 : 7
}

describe.runIf(sizeList)('performance', () => {
  it('measures loading and typing', { timeout: TIMEOUT_MS }, async () => {
    const sizes: Record<string, SizeResult> = {}
    const report = { engine: ENGINE, userAgent: navigator.userAgent, sizes }
    for (const sizeText of sizeList!.split(',')) {
      const size = Number(sizeText)
      sizes[size] = await measureSize(size, getLoadRuns(size))
      await commands.writeFile(OUTPUT_FILE, JSON.stringify(report, undefined, 2) + '\n')
    }
    expect(Object.keys(sizes)).not.toHaveLength(0)
  })
})
