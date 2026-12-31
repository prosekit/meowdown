import { describe, expect, it } from 'vitest'

import { getNodeBuilders } from './builders.ts'
import { getNodeName } from './doc-json.ts'
import { getMarkBuilders } from './inline-mark.ts'

describe('getNodeBuilders', () => {
  it('builds a node from the shared schema', () => {
    const nodes = getNodeBuilders()
    const paragraph = nodes.paragraph('hello')
    expect(getNodeName(paragraph)).toBe('paragraph')
    expect(paragraph.textContent()).toBe('hello')
  })

  it('returns a memoized instance', () => {
    expect(getNodeBuilders()).toBe(getNodeBuilders())
  })
})

describe('getMarkBuilders', () => {
  it('creates a mark with its name', () => {
    const mark = getMarkBuilders().mdStrong.create()
    expect(mark.type.name).toBe('mdStrong')
  })

  it('returns a memoized instance', () => {
    expect(getMarkBuilders()).toBe(getMarkBuilders())
  })
})
