import {
  Command,
  moveToDocSide,
  setTextblockType,
  toggleBlock,
  unwrapBlock,
} from 'wordgard/command'
import { Leaf, type Node, Plot, type Pos } from 'wordgard/doc'
import { InputRule, KeyBinding, Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState, Transaction } from 'wordgard/state'

import { docToParagraphMarkdown, paragraphMarkdownToDoc } from './converters.ts'
import {
  LineBreak,
  Table,
  Blockquote,
  CodeBlock,
  Heading,
  HorizontalRule,
  ListItem,
  Paragraph,
} from './schema.ts'
import { isSelectionInTableCell } from './table.ts'

export interface ExitBoundaryOptions {
  direction: 'up' | 'down'
  event: KeyboardEvent
}
export type ExitBoundaryHandler = (options: ExitBoundaryOptions) => boolean | void
export interface BlockOptions {
  bulletAfterHeading?: boolean | undefined
  backspaceDeletesEmptyFirstBlock?: boolean | undefined
  singleParagraph?: boolean | undefined
  onExitBoundary?: ExitBoundaryHandler | undefined
}

export const toggleHeading: Command.Pure<number> = (target, level) => {
  const { state } = target
  const block = state.sel.from.textblockParent
  if (
    !block ||
    block.type === CodeBlock.type ||
    isSelectionInTableCell(state) ||
    !Number.isSafeInteger(level) ||
    level < 1 ||
    level > 6
  )
    return false
  return setTextblockType(
    target,
    block.tag.is(Heading) && block.tag.param === level ? Paragraph : Heading.of(level),
  )
}

export const toggleBlockquote: Command.Pure = (target) => {
  return isSelectionInTableCell(target.state) ? false : toggleBlock(target, Blockquote)
}

function replaceWithRule(block: Pos.Plot, from: number, to: number): Transaction.Spec {
  if (from > block.start)
    return {
      changes: { from, to, insert: [Plot.End, HorizontalRule, Paragraph] },
      selection: GardSelection.cursor(from + 3),
      scrollIntoView: true,
    }
  if (to < block.end)
    return {
      changes: { from: block.before, to, insert: [HorizontalRule, Paragraph] },
      selection: GardSelection.cursor(block.before + 2),
      scrollIntoView: true,
    }
  const target =
    block.parent?.type === ListItem && block.parent.content.length === 1 ? block.parent : block
  const insert = target.nextSibling ? [HorizontalRule] : [HorizontalRule, Paragraph.create()]
  return {
    changes: { from: target.before, to: target.after, insert },
    selection: (context) => GardSelection.near(context, target.before + 1, 1),
    scrollIntoView: true,
  }
}

export const insertHorizontalRule: Command.Pure = ({ state }) => {
  if (state.readOnly || isSelectionInTableCell(state)) return false
  const block = state.sel.from.textblockParent
  if (!block || block.type === CodeBlock.type || state.selection.to > block.end) return false
  const { from, to } = state.selection
  return replaceWithRule(block, from, to)
}

export const insertSoftBreak: Command.Pure = ({ state }) => {
  const block = state.sel.from.textblockParent
  if (state.readOnly || !block || isSelectionInTableCell(state) || state.selection.to > block.end)
    return false
  const { from, to } = state.selection
  if (block.type !== Paragraph.type && block.type !== CodeBlock.type) return false
  if (from === to && block.type === Paragraph.type) {
    const text = block.node.textContent()
    const offset = from - block.start
    const start = text[offset - 1] === '\n' ? from - 1 : from
    if (text[start - block.start] === '\n') {
      const item = block.parent
      if (block.isFirst && item?.tag.is(ListItem)) {
        const tag = ListItem.of({
          ...item.tag.param,
          checked: false,
          collapsed: false,
          order: undefined,
        })
        if (item.tag.param.collapsed && start + 1 === block.end) {
          return {
            changes: [
              { from: start, to: start + 1 },
              { from: item.after, insert: [tag.create([Paragraph.create()])] },
            ],
            selection: GardSelection.cursor(item.after + 1),
            scrollIntoView: true,
          }
        }
        return {
          changes: { from: start, to: start + 1, insert: [Plot.End, Plot.End, tag, Paragraph] },
          selection: GardSelection.cursor(start + 4),
          scrollIntoView: true,
        }
      }
      return {
        changes: { from: start, to: start + 1, insert: [Plot.End, Paragraph] },
        selection: GardSelection.cursor(start + 2),
        scrollIntoView: true,
      }
    }
  }
  return {
    changes: { from, to, insert: [block.type === CodeBlock.type ? Leaf.text('\n') : LineBreak] },
    selection: GardSelection.cursor(from + 1),
    scrollIntoView: true,
  }
}

export function defineBulletAfterHeading(enabled?: (state: GardState) => boolean) {
  return KeyBinding.of({
    key: 'Enter',
    run: ({ state }) => {
      const block = state.sel.from.textblockParent
      if (
        state.readOnly ||
        !state.selection.isCursor ||
        !block ||
        block.before !== 0 ||
        block.type !== Heading ||
        state.selection.head !== block.end ||
        enabled?.(state) === false
      )
        return false
      const item = ListItem.of({ kind: 'bullet', checked: false, collapsed: false }).create([
        Paragraph.create(),
      ])
      return {
        changes: { from: block.after, insert: [item] },
        selection: GardSelection.cursor(block.after + 2),
        scrollIntoView: true,
      }
    },
  })
}

export function defineBackspaceEmptyFirstBlock(enabled?: (state: GardState) => boolean) {
  return KeyBinding.of({
    key: 'Backspace',
    run: ({ state }) => {
      const block = state.sel.from.textblockParent
      if (
        state.readOnly ||
        !state.selection.isCursor ||
        !block ||
        block.before !== 0 ||
        block.type !== Paragraph.type ||
        block.node.contentLength ||
        !block.nextSibling
      )
        return false
      if (enabled?.(state) === false) return true
      return {
        changes: { from: 0, to: block.after },
        selection:
          block.nextSibling.type === HorizontalRule.type
            ? GardSelection.node(0, block.nextSibling)
            : (context) => GardSelection.atStart(context),
        scrollIntoView: true,
      }
    },
  })
}

const unsetBlock: Command.Pure = (target) => {
  const { state } = target
  const block = state.sel.from.textblockParent
  if (!block || !state.selection.isCursor || state.selection.head !== block.start) return false
  if (block.type === Heading) return setTextblockType(target, Paragraph)
  if (block.isFirst && block.parent?.type === Blockquote.type)
    return unwrapBlock(target, Blockquote)
  return false
}

const blockRule = InputRule.define({
  expr: /^(?:#{1,6} |> |---)$/,
  apply(state, match) {
    const { from, to, text } = match[0]
    const block = from.textblockParent
    if (
      !block ||
      block.type !== Paragraph.type ||
      block.start !== from.pos ||
      isSelectionInTableCell(state)
    )
      return null
    if (text === '---') return replaceWithRule(block, from.pos, to.pos)
    if (text === '> ')
      return {
        changes: [
          { from: block.before, to: to.pos, insert: [Blockquote, Paragraph] },
          { from: block.after, insert: [Plot.End] },
        ],
        selection: GardSelection.cursor(block.before + 2),
      }
    return {
      changes: { from: block.before, to: to.pos, insert: [Heading.of(text.length - 1)] },
      selection: GardSelection.cursor(block.start),
    }
  },
})

export function defineExitBoundaryHandler(
  getHandler: (state: GardState) => ExitBoundaryHandler | undefined,
) {
  return Wordgard.domEventHandler('keydown', (event, editor) => {
    if (
      event.shiftKey ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      editor.compositionStarted
    )
      return false
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return false
    const handler = getHandler(editor.state)
    const selection = editor.state.selection
    if (!handler || !selection.empty) return false
    const down = event.key === 'ArrowDown'
    const next = editor.moveVertically(selection, down, undefined, true)
    if (next && next.head !== selection.head) return false
    return handler({ direction: down ? 'down' : 'up', event }) !== false
  })
}

const singleParagraph = Transaction.extender.of((tr) => {
  if (!tr.docChanged) return null
  const doc = tr.newDoc
  const markdown = docToParagraphMarkdown(doc)
  if (
    doc.content.length === 1 &&
    doc.content[0].type === Paragraph.type &&
    doc.textContent() === markdown
  )
    return null
  const next = paragraphMarkdownToDoc(markdown)
  return {
    sequential: true,
    changes: { from: 0, to: doc.length, insert: next.slice(0) },
    selection: GardSelection.cursor(Math.max(1, Math.min(tr.newSelection.head, next.length - 1))),
  }
})

function bottomCaret(last: Node, end: number) {
  let bottom = last
  let folded = false
  while (
    bottom.isPlot &&
    !bottom.isTextblock &&
    bottom.type !== Table.type &&
    bottom.content.length > 0
  ) {
    if (bottom.tag.is(ListItem) && bottom.tag.param.collapsed) {
      folded = true
      end = end - bottom.length + 1 + bottom.content[0].length
      bottom = bottom.content[0]
    } else {
      end--
      bottom = bottom.content[bottom.content.length - 1]
    }
  }
  return bottom.isPlot &&
    bottom.isTextblock &&
    bottom.type !== CodeBlock.type &&
    (folded || !bottom.contentLength)
    ? end - 1
    : null
}

const clickBelow = Wordgard.domEventHandler('mousedown', (event, editor) => {
  if (event.button !== 0 || event.target !== editor.contentDOM || editor.state.readOnly)
    return false
  const { doc, selection } = editor.state
  const last = doc.content.at(-1)
  if (!last || (last.isPlot && last.isTextblock && last.type !== CodeBlock.type)) return false
  const dom = editor.nodeDOM(doc.length - last.length)
  if (!(dom instanceof HTMLElement) || event.clientY <= dom.getBoundingClientRect().bottom)
    return false
  const caret = bottomCaret(last, doc.length)
  event.preventDefault()
  if (caret != null) {
    editor.dispatch({
      selection: event.shiftKey
        ? GardSelection.range(selection.anchor, caret)
        : GardSelection.cursor(caret),
    })
  } else {
    editor.dispatch({
      changes: { from: doc.length, insert: [Paragraph.create()] },
      selection: GardSelection.cursor(doc.length + 1),
      scrollIntoView: true,
    })
  }
  editor.focus()
  return true
})

export function defineBlocks(options: BlockOptions = {}): GardState.Extension {
  return [
    defineExitBoundaryHandler(() => options.onExitBoundary),
    KeyBinding.of({
      key: 'Escape',
      run: (editor) => {
        const { state } = editor
        return editor.compositionStarted || state.selection.empty
          ? false
          : { selection: GardSelection.near(state, state.selection.head) }
      },
    }),
    KeyBinding.of({
      key: 'Mod-ArrowUp',
      run: Command.bind(moveToDocSide, { side: 'start' }),
      shift: Command.bind(moveToDocSide, { side: 'start', extend: true }),
    }),
    KeyBinding.of({
      key: 'Mod-ArrowDown',
      run: Command.bind(moveToDocSide, { side: 'end' }),
      shift: Command.bind(moveToDocSide, { side: 'end', extend: true }),
    }),
    options.singleParagraph
      ? singleParagraph
      : [
          clickBelow,
          blockRule,
          ...[1, 2, 3, 4, 5, 6].map((level) => {
            return KeyBinding.of({
              key: 'Mod-Alt-' + level,
              run: Command.bind(toggleHeading, level),
            })
          }),
          KeyBinding.of({ key: 'Mod-Shift-b', run: toggleBlockquote }),
          KeyBinding.of({ key: 'Backspace', run: unsetBlock }),
          KeyBinding.of({
            key: 'Shift-Enter',
            run: (editor) => insertSoftBreak(editor, null) || true,
          }),
          defineBulletAfterHeading(() => !!options.bulletAfterHeading),
          defineBackspaceEmptyFirstBlock(() => !!options.backspaceDeletesEmptyFirstBlock),
        ],
  ]
}
