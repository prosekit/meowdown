import { setTextblockType } from 'wordgard/command'
import type { Node, Pos } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'

import { fromWordgardCommand, type EditorCommand } from '../editor/command.ts'

import { createCodeBlockTag, getCodeBlockAttrs } from './code-block-tag.ts'
import type { MeowdownCodeBlockAttrs } from './node-attrs.ts'
import { CodeBlock, Paragraph } from './schema.ts'

type CodeBlockAttrsInput = Partial<MeowdownCodeBlockAttrs>

function findCodeBlock(position: Pos): Pos.Plot | undefined {
  for (let scan: Pos.Plot | null = position.parent; scan; scan = scan.parent) {
    if (scan.type === CodeBlock) return scan
  }
}

/**
 * The code block that holds the selection anchor.
 */
export function getCaretCodeBlock(state: GardState): Pos.Plot | undefined {
  return findCodeBlock(state.sel.anchor)
}

function matchesAttrs(
  current: MeowdownCodeBlockAttrs | undefined,
  attrs: CodeBlockAttrsInput | undefined,
): boolean {
  if (!current) return false
  const keys = Object.keys(attrs ?? {}) as Array<keyof MeowdownCodeBlockAttrs>
  return keys.every((key) => current[key] === attrs?.[key])
}

/**
 * Turn the selected textblocks into code blocks.
 */
export function setCodeBlock(attrs?: CodeBlockAttrsInput): EditorCommand {
  const tag = createCodeBlockTag(attrs)
  return fromWordgardCommand((target) => setTextblockType(target, tag))
}

/**
 * Turn the selected textblocks into code blocks, or a matching code block back
 * into a paragraph.
 */
export function toggleCodeBlock(attrs?: CodeBlockAttrsInput): EditorCommand {
  const setParagraph = fromWordgardCommand((target) => setTextblockType(target, Paragraph))
  const setCode = setCodeBlock(attrs)
  return (state, dispatch, view) => {
    const codeBlock = findCodeBlock(state.sel.from)
    const active = codeBlock && matchesAttrs(getCodeBlockAttrs(codeBlock.node), attrs)
    return (active ? setParagraph : setCode)(state, dispatch, view)
  }
}

/**
 * Find the closest position to `position` that can hold a code block.
 */
function findInsertPosition(state: GardState, position: Pos): number | undefined {
  let child: Pos.Plot | undefined
  for (let scan: Pos.Plot | null = position.parent; scan; scan = scan.parent) {
    if (state.schema.canContain(scan.type, CodeBlock)) {
      if (!child) return position.pos
      return position.pos <= (child.start + child.end) / 2 ? child.before : child.after
    }
    child = scan
  }
}

/**
 * Insert an empty code block next to the block that holds the selection anchor,
 * and move the caret to the first textblock below it. Without a textblock
 * below, the caret moves into the code block.
 */
export function insertCodeBlock(attrs?: CodeBlockAttrsInput): EditorCommand {
  return (state, dispatch) => {
    const position = findInsertPosition(state, state.sel.anchor)
    if (state.readOnly || position == null) return false
    const codeBlock = createCodeBlockTag(attrs).create()
    dispatch?.({
      changes: { from: position, insert: [codeBlock] },
      selection: ({ doc }) => {
        let caret: number | undefined
        doc.iterate(position + codeBlock.length, doc.contentLength, (node: Node, start) => {
          if (caret != null) return false
          if (node.isPlot && node.isTextblock && start > position) caret = start + 1
          return caret == null
        })
        return GardSelection.cursor(caret ?? position + 1)
      },
      userEvent: 'insert.textblock',
    })
    return true
  }
}

/**
 * Change attributes of a code block, for example `{ language: 'js' }`. The other
 * attributes keep their values. Without `position` (the position before the
 * code block), this changes the code block that holds the selection anchor.
 */
export function setCodeBlockAttrs(attrs: CodeBlockAttrsInput, position?: number): EditorCommand {
  return (state, dispatch) => {
    const before = position ?? getCaretCodeBlock(state)?.before
    const node = before == null ? undefined : state.doc.nodeAt(before)
    const current = node?.isPlot ? getCodeBlockAttrs(node) : undefined
    if (before == null || !node?.isPlot || !current) return false
    const tag = createCodeBlockTag({ ...current, ...attrs }).withMarks(node.tag.marks)
    dispatch?.({
      changes: { from: before, to: before + 1, insert: [tag] },
      selection: state.selection,
      userEvent: 'settype',
    })
    return true
  }
}
