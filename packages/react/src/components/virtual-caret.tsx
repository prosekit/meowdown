import { defineVirtualCaret } from '@meowdown/core'
import { useMemo, useState, type ReactElement } from 'react'

import { useExtension } from '../context/editor-context.tsx'

// A leaf that owns the caret layer: React renders the div and the extension
// draws into it. `useExtension` reads the editor from context.
export function VirtualCaret(): ReactElement {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null)
  const extension = useMemo(() => (layer == null ? null : defineVirtualCaret(layer)), [layer])
  useExtension(extension)
  return <div ref={setLayer}></div>
}
