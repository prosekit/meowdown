import { expect, it } from 'vitest'
import { Command, undo, redo } from 'wordgard/command'
import { Leaf } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { history } from 'wordgard/history'

import { markdownToDoc, docToMarkdown } from './converters.ts'
import { defineInline } from './inline.ts'
import { schema, documentSchema } from './schema.ts'

it.each([0, 1, 2, 32, 33, 100])(
  'renders and re-derives %i nested formatting runs without editing the source',
  (count) => {
    const body = Array.from({ length: count }, (_, index) => '**a _' + index + '_ b**').join(' / ')
    const source = 'first\n\n> start ' + body + ' end\n\nlast\n'
    const doc = markdownToDoc(source)
    const editor = Wordgard.create({
      parent: document.body,
      doc,
      config: [schema, history(), defineInline()],
    })
    function check() {
      editor.flush()
      expect(editor.contentDOM.querySelectorAll('blockquote strong')).toHaveLength(count)
      expect(editor.contentDOM.querySelectorAll('blockquote strong em')).toHaveLength(count)
      expect(editor.state.doc.content[0]).toBe(doc.content[0])
      expect(editor.state.doc.content.at(-1)).toBe(doc.content.at(-1))
      const restored = documentSchema.docFromJSON(editor.state.doc.toJSON())
      expect(docToMarkdown(restored)).toBe(source)
    }
    try {
      check()
      editor.dispatch({})
      expect(editor.state.doc).toBe(doc)
      const start = doc.content[0].length + 2
      editor.dispatch({
        changes: {
          from: start,
          to: start + ('start ' + body + ' end').length,
          insert: [Leaf.text('plain')],
        },
      })
      editor.flush()
      expect(editor.contentDOM.querySelectorAll('strong,em')).toHaveLength(0)
      expect(Command.dispatch(editor, undo)).toBe(true)
      check()
      expect(Command.dispatch(editor, redo)).toBe(true)
      editor.flush()
      expect(editor.contentDOM.querySelectorAll('strong,em')).toHaveLength(0)
    } finally {
      editor.dom.remove()
    }
  },
)
