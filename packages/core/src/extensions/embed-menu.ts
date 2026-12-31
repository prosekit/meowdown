import { isElementLike } from '@ocavue/utils'
import type { Command } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { EMBED_MENU_BUTTON_CLASS } from '../class-names.ts'
import { defineKeymap, union } from '../editor.ts'
import { textToInlineLeaves } from '../schema/index.ts'
import { findAtomViewAt } from '../utils/atom-view.ts'

import { findImageAt, findImageForElement, type EmbedHit } from './image-click.ts'
import { stripMagicComment } from './magic-comment.ts'

function getSelectedEmbed(state: GardState): EmbedHit | undefined {
  const { from, to, empty } = state.selection
  if (empty) return
  const embed = findImageAt(state, from)
  return embed && embed.from === from && embed.to === to ? embed : undefined
}

export function convertEmbedToLink(pos: number): Command {
  return (wg: Wordgard) => {
    const embed = findImageAt(wg.state, pos)
    if (!embed || embed.kind === 'image' || embed.syntax != null) return false
    const source = stripMagicComment(wg.state.doc.textContent({ from: embed.from, to: embed.to }))
    replaceEmbed(wg, embed, embed.alt ? source.slice(1) : embed.src)
    return true
  }
}

export function deleteEmbed(pos: number): Command {
  return (wg: Wordgard) => {
    const embed = findImageAt(wg.state, pos)
    if (!embed) return false
    replaceEmbed(wg, embed, '')
    return true
  }
}

function replaceEmbed(wg: Wordgard, embed: EmbedHit, text: string): void {
  const { from, to } = embed
  wg.dispatch({
    changes: { from, to, insert: textToInlineLeaves(text) },
    selection: GardSelection.cursor(from + text.length),
    scrollIntoView: true,
  })
}

function getEmbedMenuButton(wg: Wordgard, pos: number): HTMLElement | undefined | null {
  return findAtomViewAt(wg, pos + 1)?.querySelector<HTMLElement>(`.${EMBED_MENU_BUTTON_CLASS}`)
}

function getButtonTarget(target: EventTarget | null): HTMLElement | undefined | null {
  if (!isElementLike(target)) return
  return target.closest<HTMLElement>(`.${EMBED_MENU_BUTTON_CLASS}`)
}

export type EmbedMenuOpenHandler = (embed: EmbedHit, button: HTMLElement) => void

export function defineEmbedMenuHandler(onOpen: EmbedMenuOpenHandler): GardState.Extension {
  const openSelectedEmbed: Command = (wg) => {
    const embed = getSelectedEmbed(wg.state)
    const button = embed && getEmbedMenuButton(wg, embed.from)
    if (!embed || !button) return false
    onOpen(embed, button)
    return true
  }

  return union(
    Wordgard.domEventHandler('mousedown', (event) => {
      if (!getButtonTarget(event.target)) return false
      event.preventDefault()
      return true
    }),
    Wordgard.domEventHandler('click', (event, wg) => {
      const button = getButtonTarget(event.target)
      if (!button || !wg.dom.contains(button)) return false
      event.preventDefault()
      const embed = findImageForElement(wg, button)
      if (embed) onOpen(embed, button)
      return true
    }),
    defineKeymap({ 'Mod-/': (wg) => openSelectedEmbed(wg, null) }),
  )
}
