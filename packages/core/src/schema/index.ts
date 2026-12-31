import { Schema } from 'wordgard/doc'

import { MEOWDOWN_MARK_ELEMENTS } from './marks.ts'
import { MEOWDOWN_NODE_ELEMENTS } from './nodes.ts'

export * from './marks.ts'
export * from './nodes.ts'

export const MEOWDOWN_SCHEMA_ELEMENTS: readonly Schema.Element[] = [
  ...MEOWDOWN_NODE_ELEMENTS,
  ...MEOWDOWN_MARK_ELEMENTS,
]

let cachedSchema: Schema | undefined

export function getMeowdownSchema(): Schema {
  cachedSchema ??= Schema.define(MEOWDOWN_SCHEMA_ELEMENTS)
  return cachedSchema
}
