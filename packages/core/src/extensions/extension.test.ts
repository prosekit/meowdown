import { describe, expect, it } from 'vitest'

import { setupHeadlessFixture } from '../testing/headless.ts'

describe('defineEditorExtension', () => {
  it('builds a document covering every node type', () => {
    const { n } = setupHeadlessFixture()

    const doc = n.doc(
      n.heading({ level: 1 }, 'Title'),
      n.paragraph('A paragraph.'),
      n.blockquote(n.paragraph('A quote.')),
      n.list({ kind: 'bullet' }, n.paragraph('A bullet item.')),
      n.list({ kind: 'ordered', order: 1 }, n.paragraph('An ordered item.')),
      n.list({ kind: 'task', checked: false }, n.paragraph('A task item.')),
      n.codeBlock({ language: 'ts' }, 'const x = 1'),
      n.table(
        n.tableRow(n.tableHeaderCell('H1'), n.tableHeaderCell('H2')),
        n.tableRow(n.tableCell('A1'), n.tableCell('B1')),
      ),
      n.horizontalRule(),
      n.htmlComment({ content: '<!-- a comment -->' }),
    )

    expect(doc.toJSON()).toMatchInlineSnapshot(`
      {
        "content": [
          {
            "content": [
              {
                "param": "Title",
                "type": "Text",
              },
            ],
            "type": "heading",
          },
          {
            "content": [
              {
                "param": "A paragraph.",
                "type": "Text",
              },
            ],
            "type": "paragraph",
          },
          {
            "content": [
              {
                "content": [
                  {
                    "param": "A quote.",
                    "type": "Text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "type": "blockquote",
          },
          {
            "content": [
              {
                "content": [
                  {
                    "param": "A bullet item.",
                    "type": "Text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "type": "list",
          },
          {
            "content": [
              {
                "content": [
                  {
                    "param": "An ordered item.",
                    "type": "Text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "param": {
              "checked": false,
              "collapsed": false,
              "kind": "ordered",
              "marker": null,
              "markerGap": 1,
              "order": 1,
              "taskMarker": null,
            },
            "type": "list",
          },
          {
            "content": [
              {
                "content": [
                  {
                    "param": "A task item.",
                    "type": "Text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "param": {
              "checked": false,
              "collapsed": false,
              "kind": "task",
              "marker": null,
              "markerGap": 1,
              "order": null,
              "taskMarker": null,
            },
            "type": "list",
          },
          {
            "content": [
              {
                "param": "const x = 1",
                "type": "Text",
              },
            ],
            "param": {
              "fenceLength": null,
              "fenceStyle": null,
              "language": "ts",
            },
            "type": "codeBlock",
          },
          {
            "content": [
              {
                "content": [
                  {
                    "content": [
                      {
                        "param": "H1",
                        "type": "Text",
                      },
                    ],
                    "type": "HeaderCell",
                  },
                  {
                    "content": [
                      {
                        "param": "H2",
                        "type": "Text",
                      },
                    ],
                    "type": "HeaderCell",
                  },
                ],
                "type": "TableRow",
              },
              {
                "content": [
                  {
                    "content": [
                      {
                        "param": "A1",
                        "type": "Text",
                      },
                    ],
                    "type": "Cell",
                  },
                  {
                    "content": [
                      {
                        "param": "B1",
                        "type": "Text",
                      },
                    ],
                    "type": "Cell",
                  },
                ],
                "type": "TableRow",
              },
            ],
            "type": "Table",
          },
          {
            "type": "horizontalRule",
          },
          {
            "param": {
              "content": "<!-- a comment -->",
            },
            "type": "htmlComment",
          },
        ],
        "type": "Doc",
      }
    `)
  })
})
