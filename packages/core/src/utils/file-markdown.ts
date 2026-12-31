const IMAGE_FILE_EXTENSIONS = new Set(['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'])

function isImageFile(file: { name: string; type?: string }): boolean {
  if (file.type?.startsWith('image/')) return true

  const extensionSeparator = file.name.lastIndexOf('.')
  if (extensionSeparator === -1) return false

  const extension = file.name.slice(extensionSeparator + 1).toLowerCase()
  return IMAGE_FILE_EXTENSIONS.has(extension)
}

/**
 * The markdown a saved file becomes: `![](destination)` for an image (a
 * `type` starting with `image/` or a recognized image filename extension), a
 * `[name](destination)` link otherwise, with `\`, `[`, and `]` escaped in the
 * name. Exported so a host command that inserts file links itself (e.g. an
 * attach-file picker) produces markdown byte-identical to a paste/drop.
 */
export function buildFileMarkdown(
  file: { name: string; type?: string | undefined },
  destination: string,
): string {
  return isImageFile(file)
    ? `![](${destination})`
    : `[${escapeLinkText(file.name)}](${destination})`
}

/**
 * Escape `\`, `[`, and `]` so a filename stays inside its `[text]` label.
 */
function escapeLinkText(name: string): string {
  return name.replaceAll(/[\\[\]]/g, String.raw`\$&`)
}
