import { type Command, setTextblockType, unwrapBlock } from 'wordgard/command'
import { Slice } from 'wordgard/doc'
import { GardSelection, GardState } from 'wordgard/state'

import { scrollHiddenCaret } from './commands-scroll.ts'
import { markdownToDoc, paragraphMarkdownToDoc } from './converters.ts'
import { Paragraph, ListItem, Blockquote, Frontmatter } from './schema.ts'

const commandOptions = GardState.Facet.define<{ singleParagraph?: boolean | undefined }>()
export function defineCommandOptions(options: { singleParagraph?: boolean | undefined }) {
  return [commandOptions.of(options), scrollHiddenCaret]
}

export const insertMarkdown: Command.Pure<string> = ({ state }, markdown) => {
  if (state.readOnly || !markdown.trim()) return false
  const source = state.facet(commandOptions)[0]?.singleParagraph
    ? paragraphMarkdownToDoc(markdown, state.schema)
    : markdownToDoc(markdown, { schema: state.schema })
  const inline = source.content.length === 1 && source.firstChild?.type === Paragraph.type
  const at = Math.max(state.selection.from, state.doc.firstChild?.type === Frontmatter ? 1 : 0)
  const slice = Slice.get(source, inline ? 1 : 0, inline ? source.length - 1 : source.length)
  return {
    changes: GardSelection.cursor(at).replaceWith(slice),
    selection: (context, changes) => {
      let end = at
      changes.iterChangedRanges((_from, _to, _start, to) => {
        end = to
      })
      return GardSelection.near(context, end, -1, -1)
    },
    scrollIntoView: true,
  }
}

export const turnIntoText: Command.Pure = (target) => {
  const { state } = target
  const block = state.sel.from.textblockParent
  if (!block || state.readOnly) return false
  if (block.type !== Paragraph.type) return setTextblockType(target, Paragraph)
  const parent = block.parent
  if (parent?.type === ListItem || parent?.type === Blockquote.type)
    return unwrapBlock(target, parent.type)
  return false
}

export const deleteBlock: Command.Pure<number> = ({ state }, pos) => {
  if (state.readOnly || pos < 0 || pos >= state.doc.length) return false
  const block = state.doc.resolveNode(pos)
  if (!block || block.node.isInline || block.type === Frontmatter || !block.parent) return false
  const only =
    block.parent.node.content.length === 1 ||
    (block.parent.node.isDoc &&
      state.doc.firstChild?.type === Frontmatter &&
      state.doc.content.length === 2)
  return {
    changes: { from: pos, to: block.after, insert: only ? [Paragraph.create()] : [] },
    selection: (context) => GardSelection.near(context, Math.min(pos, context.doc.length), 1),
    scrollIntoView: true,
  }
}

export const selectTextBetween: Command.Pure<{
  anchor: number
  head: number
  bias?: 1 | -1
}> = ({ state }, { anchor, head, bias }) => {
  if (Math.min(anchor, head) < 0 || Math.max(anchor, head) > state.doc.length) return false
  return {
    selection(context) {
      const direction = bias ?? (anchor <= head ? 1 : -1)
      const end = GardSelection.near(context, head, direction, direction)
      if (anchor === head) return end
      const opposite = direction === 1 ? -1 : 1
      const start = GardSelection.near(context, anchor, opposite, opposite)
      if (start.head < end.head !== anchor < head) return end
      return GardSelection.range(start.head, end.head)
    },
  }
}
