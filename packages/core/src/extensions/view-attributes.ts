import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { getEditorConfig } from './editor-config.ts'

export interface ViewAttributes {
  readonly [name: string]: string
}

/**
 * Add DOM attributes to the editable root. `class` and `style` values from
 * every such extension are combined, so applying this more than once adds
 * classes instead of replacing them.
 */
export function defineViewAttributes(
  attributes: ViewAttributes | ((state: GardState) => ViewAttributes),
): GardState.Extension {
  return Wordgard.contentAttributes.of(
    typeof attributes === 'function' ? (view) => attributes(view.state) : attributes,
  )
}

function getConfigAttributes(state: GardState): ViewAttributes {
  const config = getEditorConfig(state)
  const attributes: Record<string, string> = {}
  if (config.editorClassName) {
    attributes.class = config.editorClassName
  }
  if (config.spellCheck != null) {
    attributes.spellcheck = String(config.spellCheck)
  }
  if (config.writingSuggestions != null) {
    attributes.writingsuggestions = String(config.writingSuggestions)
  }
  if (config.autoCorrect != null) {
    attributes.autocorrect = config.autoCorrect ? 'on' : 'off'
  }
  if (config.autoCapitalize != null) {
    attributes.autocapitalize = config.autoCapitalize
  }
  if (config.enterKeyHint != null) {
    attributes.enterkeyhint = config.enterKeyHint
  }
  if (config.dir != null) {
    attributes.dir = config.dir
  }
  if (config.lang != null) {
    attributes.lang = config.lang
  }
  if (config.ariaLabel != null) {
    attributes['aria-label'] = config.ariaLabel
  }
  return attributes
}

/**
 * Add the DOM attributes that the editor configuration sets.
 */
export function defineConfigAttributes(): GardState.Extension {
  return defineViewAttributes(getConfigAttributes)
}
