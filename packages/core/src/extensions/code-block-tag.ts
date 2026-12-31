import { Node, type Plot, type Pos } from 'wordgard/doc'
import type { GardState } from 'wordgard/state'

import type { MeowdownCodeBlockAttrs } from './node-attrs.ts'
import { CodeBlock } from './schema.ts'

/**
 * Create a code block tag. Every missing attribute gets its default, so that
 * equal code blocks have equal tags.
 */
export function createCodeBlockTag(
  attrs?: Partial<MeowdownCodeBlockAttrs>,
): Plot.Tag<MeowdownCodeBlockAttrs> {
  return CodeBlock.of({
    language: attrs?.language ?? '',
    fenceStyle: attrs?.fenceStyle ?? null,
    fenceLength: attrs?.fenceLength ?? null,
  })
}

/**
 * The code block that holds both ends of the selection.
 */
export function getSelectedCodeBlock(state: GardState): Pos.Plot | undefined {
  const { anchor, head } = state.sel
  const block = head.parent
  if (!block.type.hasRole(Node.Role.Code) || block.start !== anchor.parent.start) return
  return block
}

/**
 * The attributes of a code block node or tag.
 */
export function getCodeBlockAttrs(node: Plot | Plot.Tag): MeowdownCodeBlockAttrs | undefined {
  const tag = 'content' in node ? node.tag : node
  return tag.is(CodeBlock) ? tag.param : undefined
}
