import { GardState } from 'wordgard/state'

import { MeowdownFrontmatter, type Frontmatter } from '../schema/index.ts'

export type { Frontmatter }

/**
 * Registers the frontmatter leaf node in the editor schema.
 */
export function defineDocFrontmatterAttr(): GardState.Extension {
  return GardState.schemaElement.of(MeowdownFrontmatter)
}
