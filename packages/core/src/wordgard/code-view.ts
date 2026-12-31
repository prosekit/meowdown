import { Elt, type Plot } from 'wordgard/doc'
import { Decoration, KeyBinding, Widget, Wordgard } from 'wordgard/editor'
import { history } from 'wordgard/history'
import { GardSelection, type GardState } from 'wordgard/state'

import { NON_PROSE_ATTRS } from '../utils/non-prose-attrs.ts'

import { CodeBlock, CodeBlockLanguage, Fence } from './schema.ts'

export { codeBlockLanguages, type LanguageItem } from '../extensions/code-block-languages.ts'

export interface CodeBlockViewProps {
  view: Wordgard
  node: Plot
  root: HTMLElement
  getPos: () => number | undefined
  language: string
  selected: boolean
  caretInside: boolean
  setLanguage: (language: string) => void
  openMenu: (open: VoidFunction) => VoidFunction
}

export interface CodeBlockSlot extends CodeBlockViewProps {
  id: number
  host: HTMLElement
}

export function deleteCodeBlock(view: Wordgard, pos: number) {
  const block = view.state.doc.resolvePlot(pos)
  if (view.state.readOnly || block?.type !== CodeBlock.type) return
  view.dispatch({
    changes: { correct: { from: block.before, to: block.after } },
    selection: (context, mapping) => GardSelection.near(context, mapping.mapPos(pos), 1),
    annotations: history.isolate.of(true),
    scrollIntoView: true,
  })
}

export function defineCodeBlockViews(
  className: string,
  render: (slots: CodeBlockSlot[]) => void,
): GardState.Extension {
  let nextId = 0
  const hosts = new Map<HTMLElement, number>()
  const openers = new Map<HTMLElement, VoidFunction>()
  let current: CodeBlockSlot[] = []
  const widget = Widget.create({
    render: () => document.createElement('div'),
    propagateEvent: false,
    connect(_value, host) {
      if (host instanceof HTMLElement) hosts.set(host, nextId++)
    },
    disconnect(_value, host) {
      if (host instanceof HTMLElement) hosts.delete(host)
    },
  })
  function update(view: Wordgard) {
    if (!view.dom.isConnected) return
    const slots: CodeBlockSlot[] = []
    const { selection } = view.state
    for (const [host, id] of hosts) {
      const root = host.parentElement
      if (!root) continue
      const found = view.nodeFromDOM(root)
      if (!found?.node.isPlot || found.node.type !== CodeBlock.type) continue
      const { node, pos } = found
      const selected = selection instanceof GardSelection.Node && selection.from === pos
      const caretInside = selection.from > pos && selection.to < pos + node.length
      const previous = current[slots.length]
      if (
        previous?.host === host &&
        previous.root === root &&
        previous.node === node &&
        previous.selected === selected &&
        previous.caretInside === caretInside
      ) {
        slots.push(previous)
        continue
      }
      const getPos = () => view.nodeFromDOM(root)?.pos
      slots.push({
        id,
        host,
        root,
        node,
        view,
        selected,
        caretInside,
        getPos,
        language: node.mark(CodeBlockLanguage) ?? '',
        setLanguage(language) {
          const position = getPos()
          if (position == null || view.state.readOnly) return
          const block = view.state.doc.resolvePlot(position)
          if (block?.type !== CodeBlock.type) return
          let marks = CodeBlockLanguage.removeFromSet(block.node.marks)
          if (language) marks = CodeBlockLanguage.of(language).addToSet(marks)
          if (block.node.mark(Fence)?.fenceStyle === 'dollar' && language !== 'math')
            marks = Fence.removeFromSet(marks)
          view.dispatch({
            changes: { from: position, to: position + 1, insert: [CodeBlock.withMarks(marks)] },
          })
        },
        openMenu(open) {
          openers.set(host, open)
          return () => {
            if (openers.get(host) === open) openers.delete(host)
          }
        },
      })
    }
    if (slots.length !== current.length || slots.some((slot, index) => slot !== current[index])) {
      current = slots
      render(slots)
    }
  }
  return [
    Decoration.Tag.shape(CodeBlock, (tag) => {
      return Elt.mk<Widget | string>('div', { class: className, 'data-testid': 'code-block' }, [
        Elt.mk(
          'pre',
          {
            ...NON_PROSE_ATTRS,
            'data-language': tag.mark(CodeBlockLanguage) ?? '',
            'data-scroll-x': '',
          },
          [Elt.mk('code', [0])],
        ),
        widget,
      ])
    }),
    Wordgard.Plugin.define((view) => ({
      connect() {
        queueMicrotask(() => update(view))
      },
      update() {
        if (hosts.size > 0 || current.length > 0) view.scheduleDOMRead(() => update(view))
      },
      docUpdate() {
        update(view)
      },
    })),
    KeyBinding.of({
      key: 'Mod-/',
      run: (view) => {
        const block = view.state.sel.head.textblockParent
        if (block?.type !== CodeBlock.type || view.state.selection.from < block.start) return false
        for (const [host, open] of openers) {
          if (host.parentElement && view.nodeFromDOM(host.parentElement)?.pos === block.before) {
            open()
            return true
          }
        }
        return false
      },
    }),
  ]
}
