import { matchEmbed, type EmbedKind } from '@meowdown/markdown'
import type { Command } from 'wordgard/command'
import { Leaf, Slice } from 'wordgard/doc'
import { KeyBinding, type Wordgard } from 'wordgard/editor'
import { history } from 'wordgard/history'
import { GardState, GardSelection } from 'wordgard/state'

import {
  EMBED_MENU_BUTTON_CLASS,
  ICON_BUTTON_CLASS,
  ICON_CLASS,
  getIconClass,
} from '../class-names.ts'
import { stripMagicComment } from '../extensions/magic-comment.ts'

import type { MdImageAttrs } from './inline-parser.ts'
import { getInlineRuns, type InlineOptions } from './inline-runs.ts'

export interface EmbedHit {
  kind: EmbedKind | 'image'
  src: string
  alt: string
  syntax: MdImageAttrs['syntax']
  from: number
  to: number
}

const embedOptions = new WeakMap<EmbedHit, InlineOptions>()
export function findEmbed(
  state: GardState,
  from: number,
  options?: InlineOptions,
): EmbedHit | undefined {
  if (from > state.doc.length) return
  const block = state.doc.resolve(from).textblockParent
  if (!block) return
  for (const run of getInlineRuns(block.node, options, state.doc)) {
    if (run.mark.name !== 'mdImage' || block.start + run.from !== from) continue
    const { src, alt, syntax } = run.mark.attrs
    const hit: EmbedHit = {
      kind: matchEmbed(src) ?? 'image',
      src,
      alt,
      syntax,
      from,
      to: block.start + run.to,
    }
    if (options) embedOptions.set(hit, options)
    return hit
  }
}

type Handler = (hit: EmbedHit, button: HTMLElement) => void
const handlers = GardState.Facet.define<Handler>()
const lookup = new WeakMap<HTMLElement, () => EmbedHit | undefined>()
export function createEmbedMenuButton(resolve: () => EmbedHit | undefined, editor: Wordgard) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = EMBED_MENU_BUTTON_CLASS + ' ' + ICON_BUTTON_CLASS
  button.tabIndex = -1
  button.setAttribute('aria-label', 'More')
  button.setAttribute('aria-haspopup', 'menu')
  button.title = /Mac|iPhone|iPad/.test(navigator.platform) ? 'More (⌘/)' : 'More (Ctrl+/)'
  button.dataset.testid = 'embed-menu'
  const icon = document.createElement('span')
  icon.className = ICON_CLASS + ' ' + getIconClass('ellipsis')
  icon.setAttribute('aria-hidden', 'true')
  button.append(icon)
  lookup.set(button, resolve)
  button.addEventListener('mousedown', (event) => event.preventDefault())
  button.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    const hit = resolve()
    if (hit) editor.state.facet(handlers)[0]?.(hit, button)
  })
  return button
}
export function defineEmbedMenuHandler(handler: Handler): GardState.Extension {
  return [
    handlers.of(handler),
    KeyBinding.of({
      key: 'Mod-/',
      run(editor) {
        const { selection } = editor.state
        if (selection.empty) return false
        for (const button of editor.contentDOM.querySelectorAll<HTMLElement>(
          '[data-testid="embed-menu"]',
        )) {
          const hit = lookup.get(button)?.()
          if (hit && selection.from === hit.from && selection.to === hit.to) {
            handler(hit, button)
            return true
          }
        }
        return false
      },
    }),
  ]
}

function replace(hit: EmbedHit, text: string) {
  return {
    changes: { from: hit.from, to: hit.to, insert: text ? [Leaf.text(text)] : [] },
    selection: GardSelection.cursor(hit.from + text.length),
    annotations: history.isolate.of(true),
  }
}
export const convertEmbedToLink: Command.Pure<EmbedHit> = ({ state }, embed) => {
  const hit = findEmbed(state, embed.from, embedOptions.get(embed))
  if (state.readOnly || !hit || hit.src !== embed.src || hit.kind === 'image' || hit.syntax)
    return false
  const source = Slice.get(state.doc, hit.from, hit.to).textContent()
  return replace(hit, hit.alt ? stripMagicComment(source).slice(1) : hit.src)
}
export const deleteEmbed: Command.Pure<EmbedHit> = ({ state }, embed) => {
  const hit = findEmbed(state, embed.from, embedOptions.get(embed))
  if (state.readOnly || !hit || hit.src !== embed.src) return false
  return replace(hit, '')
}
