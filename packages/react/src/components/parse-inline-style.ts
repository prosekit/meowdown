import type { CSSProperties } from 'react'

/**
 * Converts the value of an HTML `style` attribute to a React `style` prop.
 */
export function parseInlineStyle(style: string): CSSProperties {
  const properties: Record<string, string> = {}
  for (const declaration of style.split(';')) {
    const colonIndex = declaration.indexOf(':')
    if (colonIndex < 0) continue
    const name = declaration.slice(0, colonIndex).trim()
    const value = declaration.slice(colonIndex + 1).trim()
    if (!name || !value) continue
    properties[name.startsWith('--') ? name : toCamelCase(name)] = value
  }
  return properties
}

function toCamelCase(name: string): string {
  return name.replaceAll(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase())
}
