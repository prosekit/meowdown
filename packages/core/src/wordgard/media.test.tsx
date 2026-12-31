import '../testing/locator.ts'

import { returnTrue } from '@ocavue/utils'
import { expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { Wordgard } from 'wordgard/editor'

import { markdownToDoc, docToMarkdown } from './converters.ts'
import { defineInline, type InlineOptions } from './inline.ts'
import { schema } from './schema.ts'

const root = page.locate('wg-content')
function setupMedia(markdown: string, options: InlineOptions) {
  const editor = Wordgard.create({
    parent: document.body,
    doc: markdownToDoc(markdown),
    config: [schema, defineInline(options)],
  })
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

it('renders adjacent file pills with independent sizes', async () => {
  using fixture = setupMedia('[first](a.pdf)[second](b.zip)', {
    resolveFileLink: returnTrue,
    resolveFileInfo: (href) => Promise.resolve({ size: href === 'a.pdf' ? 1500 : 12 }),
  })
  const { editor } = fixture
  const pills = root.getByTestId('file-pill')
  await expect.element(pills.first()).toHaveAttribute('data-file-kind', 'pdf')
  await expect.element(pills.last()).toHaveAttribute('data-file-kind', 'archive')
  await expect.element(pills.last()).toBeVisible()
  await expect.element(pills.first().getByTestId('file-pill-size')).toHaveTextContent('1.5 KB')
  await expect.element(pills.last().getByTestId('file-pill-size')).toHaveTextContent('12 B')
  expect(docToMarkdown(editor.state.doc)).toBe('[first](a.pdf)[second](b.zip)\n')
})

it('resolves a host image without rewriting its source', async () => {
  using fixture = setupMedia('![pic](asset:123)', {
    resolveImageUrl: () => {
      return Promise.resolve('data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=')
    },
  })
  const { editor } = fixture
  await expect.element(root.locate('img')).toHaveAttribute('alt', 'pic')
  expect(docToMarkdown(editor.state.doc)).toBe('![pic](asset:123)\n')
})
