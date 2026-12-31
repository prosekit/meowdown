import {
  defineCodeBlockPreviewPlugin,
  MeowdownCodeBlock,
  union,
  type CodeBlockAttrs,
} from '@meowdown/core'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Elt, type Plot } from 'wordgard/doc'
import { Decoration, Widget, Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import styles from '../components/code-block-view.module.css'
import { CodeBlockView } from '../components/code-block-view.tsx'
import type { CodeBlockViewProps, ReactNodeViewComponent } from '../components/types.ts'

import { defineCodeBlockMenuKeymap } from './block-menu.ts'

interface CodeBlockInstance {
  root: Root
  container: HTMLDivElement
  wg: Wordgard
  component: ReactNodeViewComponent
  render: () => void
}

const activeInstances = new WeakMap<Wordgard, Set<CodeBlockInstance>>()

function getInstances(wg: Wordgard): Set<CodeBlockInstance> {
  let set = activeInstances.get(wg)
  if (!set) {
    set = new Set()
    activeInstances.set(wg, set)
  }
  return set
}

function findCodeBlockPos(
  wg: Wordgard,
  container: HTMLElement,
): { pos: number; node: Plot } | null {
  const wrapper = container.parentElement
  if (!wrapper || !wg.dom.contains(wrapper)) return null
  const found = wg.nodeFromDOM(wrapper)
  if (!found || !found.node.isPlot || found.node.type !== MeowdownCodeBlock) return null
  return { pos: found.pos, node: found.node }
}

function createCodeBlockWidget(component: ReactNodeViewComponent): Widget<null> {
  const roots = new WeakMap<Element, CodeBlockInstance>()

  return Widget.create({
    render(_value, wg) {
      const container = document.createElement('div')
      container.style.display = 'contents'

      const root = createRoot(container)
      const instance: CodeBlockInstance = {
        root,
        container,
        wg,
        component,
        render() {
          const found = findCodeBlockPos(wg, container)
          if (!found) return
          const { pos, node } = found
          const { state } = wg
          const block = state.sel.from.textblockParent
          const caretInside =
            block != null && block.type === MeowdownCodeBlock && block.before === pos
          const selected =
            state.selection instanceof GardSelection.Node && state.selection.from === pos

          const wrapper = container.parentElement
          if (wrapper) {
            if (selected) wrapper.setAttribute('data-selected', '')
            else wrapper.removeAttribute('data-selected')
          }

          const getPos = () => findCodeBlockPos(wg, container)?.pos
          const setLanguage = (language: string) => {
            const current = findCodeBlockPos(wg, container)
            if (!current) return
            const currentParam = current.node.tag.param as CodeBlockAttrs
            const nextTag = MeowdownCodeBlock.of({
              ...currentParam,
              language,
            })
            wg.dispatch({
              changes: {
                from: current.pos,
                to: current.pos + current.node.length,
                insert: [nextTag.create(current.node.content)],
              },
              scrollIntoView: true,
            })
          }

          const props: CodeBlockViewProps = {
            node,
            wg,
            getPos,
            caretInside,
            selected,
            setLanguage,
          }
          root.render(createElement(component, props))
        },
      }

      roots.set(container, instance)
      getInstances(wg).add(instance)
      // Defer initial render until container is attached inside its wrapper.
      queueMicrotask(() => {
        if (container.isConnected) instance.render()
      })
      return container
    },
    connect(_value, dom) {
      if (!(dom instanceof Element)) return
      const instance = roots.get(dom)
      instance?.render()
    },
    disconnect(_value, dom) {
      if (!(dom instanceof Element)) return
      const instance = roots.get(dom)
      if (!instance) return
      getInstances(instance.wg).delete(instance)
      roots.delete(dom)
      // Unmount asynchronously to avoid racing with React's own commit phase.
      queueMicrotask(() => {
        instance.root.unmount()
      })
    },
    propagateEvent: false,
    inFlow: false,
  })
}

export function defineCodeBlockView(
  component: ReactNodeViewComponent = CodeBlockView,
): GardState.Extension {
  const widget = createCodeBlockWidget(component)
  return union(
    Decoration.Tag.wrapper(
      MeowdownCodeBlock,
      Elt.mk(
        'div',
        {
          class: styles.Root,
          'data-code-block': '',
          'data-testid': 'code-block',
        },
        [0, widget],
      ),
    ),
    Wordgard.updateListener.of((update) => {
      const set = activeInstances.get(update.editor)
      if (!set || set.size === 0) return
      if (!update.docChanged && !update.selectionSet) return
      for (const instance of set) {
        instance.render()
      }
    }),
    defineCodeBlockPreviewPlugin(),
    defineCodeBlockMenuKeymap(),
  )
}
