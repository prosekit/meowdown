import { setTextblockType, unwrapBlock, type Command } from 'wordgard/command'
import { Leaf, Node, Slice, type Pos } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { MeowdownParagraph, getPlotText } from '../schema/index.ts'

import { unwrapList } from './list.ts'

/** @internal */
export function selectText(anchor: number, head?: number): Command.Pure {
  return () => ({
    selection: GardSelection.range(anchor, head ?? anchor),
    userEvent: 'select',
  })
}

/** @internal */
export function selectTextBetween(anchor: number | Pos, head: number | Pos): Command.Pure {
  const anchorPos = typeof anchor === 'number' ? anchor : anchor.pos
  const headPos = typeof head === 'number' ? head : head.pos
  return () => ({
    selection: GardSelection.range(anchorPos, headPos),
    userEvent: 'select',
  })
}

/** @internal */
export function insertMarkdown(markdown: string): Command.Pure {
  return ({ state }) => {
    if (!markdown.trim()) return false
    const doc = markdownToDoc(markdown, { schema: state.schema })
    if (doc.content.length === 0) return false

    const first = doc.content[0]
    const isSingleParagraph =
      doc.content.length === 1 && first.isPlot && first.type === MeowdownParagraph.type

    const slice = isSingleParagraph ? Slice.of(first.content) : Slice.of(doc.content)

    const { from } = state.selection
    return {
      changes: { from, to: from, fit: slice },
      selection: (cx, changes) => {
        if (isSingleParagraph) {
          return GardSelection.near(cx, changes.mapPos(from, 1))
        }
        let end = changes.mapPos(from, 1)
        changes.iterChangedRanges((_oldA, _oldB, _newA, newB) => {
          end = newB
        })
        return GardSelection.near(cx, end, -1, -1)
      },
      scrollIntoView: true,
      userEvent: 'insert',
    }
  }
}

/**
 * Inserts menu trigger text (`/`, `[[`, `@`, `#`) at the cursor. When a
 * non-space character sits right before the caret, a space is inserted first
 * so the trigger can match, like a user would type it. In a code block, where
 * no menu can open, the command does nothing.
 *
 * @internal
 */
export function insertTrigger(text: string): Command.Pure {
  return ({ state }) => {
    if (!text) return false
    const pos = state.sel.from
    const block = pos.textblockParent
    if (!block || block.type.hasRole(Node.Role.Code)) return false

    const offset = pos.pos - block.start
    const blockText = getPlotText(block.node)
    const charBefore = offset > 0 ? blockText[offset - 1] : ''
    const needsSpace = charBefore !== '' && !/\s/u.test(charBefore)
    const insertText = needsSpace ? ` ${text}` : text
    const marks = state.sel.activeMarks

    const { from, to } = state.selection
    return {
      changes: { from, to, insert: [Leaf.text(insertText, marks)] },
      selection: GardSelection.cursor(from + insertText.length),
      scrollIntoView: true,
      userEvent: 'input',
    }
  }
}

/**
 * Turns the current block into plain text, peeling one layer per call: a
 * non-paragraph textblock becomes a paragraph, then a paragraph in a list
 * loses its marker, then a paragraph in a blockquote lifts out of it.
 *
 * @internal
 */
export function turnIntoText(): Command.Pure {
  return (target) => {
    const block = target.state.sel.from.textblockParent
    if (block && block.type !== MeowdownParagraph.type) {
      return setTextblockType(target, MeowdownParagraph)
    }
    return unwrapList()(target, null) || unwrapBlock(target, null)
  }
}

/** @internal */
export function scrollIntoView(): Command.Pure {
  return () => ({ scrollIntoView: true })
}

/**
 * Deletes the block at `pos` and puts the caret where it was. A block that is
 * the only child of its parent gives way to an empty default block (usually a
 * paragraph), since the parent cannot be left empty.
 *
 * @internal
 */
export function deleteBlock(pos: number): Command.Pure {
  return ({ state }) => {
    const resolved = state.doc.resolveNode(pos)
    if (!resolved || !resolved.parent) return false

    const end = pos + resolved.node.length
    const isOnlyChild = resolved.parent.node.content.length === 1
    if (isOnlyChild) {
      const replacement = state.schema.defaultContentPlot(resolved.parent.type)
      const node = replacement
        ? state.schema.createAndFill(replacement)
        : MeowdownParagraph.create()
      return {
        changes: { from: pos, to: end, insert: [node] },
        selection: (cx) => GardSelection.near(cx, Math.min(pos + 1, cx.doc.length), 1),
        scrollIntoView: true,
        userEvent: 'delete',
      }
    }

    return {
      changes: { from: pos, to: end },
      selection: (cx) => GardSelection.near(cx, Math.min(pos, cx.doc.length), 1),
      scrollIntoView: true,
      userEvent: 'delete',
    }
  }
}

export function defineEditorCommands(): GardState.Extension {
  return []
}
