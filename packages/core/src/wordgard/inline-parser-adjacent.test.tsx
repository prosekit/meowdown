import { expect, it } from 'vitest'
import { Wordgard } from 'wordgard/editor'

import { markdownToDoc } from './converters.ts'
import { defineInline } from './inline.ts'
import { schema } from './schema.ts'

it.each([
  ['[a](x)[a](x)', 'a[data-md-href="x"]', 2],
  ['![a](x.png)![a](x.png)', '[data-md-preview="mdImage"] img', 2],
  ['[[a]][[b]]', '[data-md-preview="mdWikilink"]', 2],
  ['[[a]][[a]]', '[data-md-preview="mdWikilink"]', 2],
  ['[[a]][[a]][[a]]', '[data-md-preview="mdWikilink"]', 3],
] as const)('renders adjacent units independently in %s', async (markdown, selector, count) => {
  const editor = Wordgard.create({
    parent: document.body,
    config: [
      schema,
      defineInline({
        resolveImageUrl: () => 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=',
      }),
    ],
    doc: markdownToDoc(markdown),
  })
  try {
    await expect.poll(() => editor.contentDOM.querySelectorAll(selector).length).toBe(count)
  } finally {
    editor.dom.remove()
  }
})
