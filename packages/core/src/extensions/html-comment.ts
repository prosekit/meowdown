import { GardState } from 'wordgard/state'

import { MeowdownHTMLComment, type MeowdownHTMLCommentParam } from '../schema/index.ts'

export type MeowdownHTMLCommentAttrs = MeowdownHTMLCommentParam

/**
 * Registers the invisible, atomic HTML comment block node (`<!-- ... -->`).
 */
export function defineHTMLComment(): GardState.Extension {
  return GardState.schemaElement.of(MeowdownHTMLComment)
}
