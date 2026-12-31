import type { Node } from 'wordgard/doc'

export const sampleContent: Node.JSON = {
  type: 'Doc',
  content: [
    {
      type: 'heading',
      content: [{ type: 'Text', param: 'Meowdown' }],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'Text',
          param: 'A minimal markdown editor playground. Try editing this content.',
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'Text',
          param:
            'This paragraph has *italic*, **bold**, ~~strikethrough~~, and `inline code`. Also a [link to Lezer](https://lezer.codemirror.net).',
        },
      ],
    },
    {
      type: 'heading',
      param: { level: 2, setextUnderline: null, closingHashes: null },
      content: [{ type: 'Text', param: 'Headings' }],
    },
    {
      type: 'heading',
      param: { level: 3, setextUnderline: null, closingHashes: null },
      content: [{ type: 'Text', param: 'This is an H3' }],
    },
    {
      type: 'heading',
      param: { level: 2, setextUnderline: null, closingHashes: null },
      content: [{ type: 'Text', param: 'Blockquote' }],
    },
    {
      type: 'blockquote',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'Text',
              param: 'In markdown, a line starting with > becomes a blockquote.',
            },
          ],
        },
      ],
    },
    {
      type: 'heading',
      param: { level: 2, setextUnderline: null, closingHashes: null },
      content: [{ type: 'Text', param: 'Bullet list' }],
    },
    {
      type: 'list',
      param: {
        kind: 'bullet',
        order: null,
        checked: false,
        collapsed: false,
        marker: '-',
        taskMarker: null,
        markerGap: 1,
      },
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'Text', param: 'First item' }],
        },
      ],
    },
    {
      type: 'list',
      param: {
        kind: 'bullet',
        order: null,
        checked: false,
        collapsed: false,
        marker: '-',
        taskMarker: null,
        markerGap: 1,
      },
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'Text', param: 'Second item' }],
        },
        {
          type: 'list',
          param: {
            kind: 'bullet',
            order: null,
            checked: false,
            collapsed: false,
            marker: '-',
            taskMarker: null,
            markerGap: 1,
          },
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'Text', param: 'A nested bullet' }],
            },
          ],
        },
      ],
    },
    {
      type: 'heading',
      param: { level: 2, setextUnderline: null, closingHashes: null },
      content: [{ type: 'Text', param: 'Ordered list' }],
    },
    {
      type: 'list',
      param: {
        kind: 'ordered',
        order: 1,
        checked: false,
        collapsed: false,
        marker: '.',
        taskMarker: null,
        markerGap: 1,
      },
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'Text', param: 'Step one' }],
        },
      ],
    },
    {
      type: 'list',
      param: {
        kind: 'ordered',
        order: null,
        checked: false,
        collapsed: false,
        marker: '.',
        taskMarker: null,
        markerGap: 1,
      },
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'Text', param: 'Step two' }],
        },
      ],
    },
    {
      type: 'heading',
      param: { level: 2, setextUnderline: null, closingHashes: null },
      content: [{ type: 'Text', param: 'Code block' }],
    },
    {
      type: 'codeBlock',
      param: { language: 'ts', fenceStyle: null, fenceLength: null },
      content: [
        { type: 'Text', param: 'function hello(name: string) {' },
        { type: 'LineBreak' },
        { type: 'Text', param: '  console.log(`Hello, ${name}!`)' },
        { type: 'LineBreak' },
        { type: 'Text', param: '}' },
      ],
    },
    {
      type: 'heading',
      param: { level: 2, setextUnderline: null, closingHashes: null },
      content: [{ type: 'Text', param: 'Table' }],
    },
    {
      type: 'Table',
      content: [
        {
          type: 'TableRow',
          content: [
            {
              type: 'HeaderCell',
              content: [{ type: 'Text', param: 'Syntax' }],
            },
            {
              type: 'HeaderCell',
              content: [{ type: 'Text', param: 'Description' }],
            },
          ],
        },
        {
          type: 'TableRow',
          content: [
            {
              type: 'Cell',
              content: [{ type: 'Text', param: '# Heading' }],
            },
            {
              type: 'Cell',
              content: [{ type: 'Text', param: 'Creates a heading' }],
            },
          ],
        },
        {
          type: 'TableRow',
          content: [
            {
              type: 'Cell',
              content: [{ type: 'Text', param: '- item' }],
            },
            {
              type: 'Cell',
              content: [{ type: 'Text', param: 'Creates a bullet list' }],
            },
          ],
        },
      ],
    },
    {
      type: 'horizontalRule',
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'Text',
          param: 'Above is a horizontal rule. Happy editing!',
        },
      ],
    },
  ],
}

export const sampleContentMarkdown = `# Meowdown

A minimal markdown editor playground. Try editing this content.

This paragraph has *italic*, **bold**, ~~strikethrough~~, and \`inline code\`. Also a [link to Lezer](https://lezer.codemirror.net).

## Headings

### This is an H3

## Blockquote

> In markdown, a line starting with > becomes a blockquote.

## Bullet list

- First item
- Second item
  - A nested bullet

## Ordered list

1. Step one
2. Step two

## Code block

\`\`\`ts
function hello(name: string) {
  console.log(\`Hello, \${name}!\`)
}
\`\`\`

## Table

| Syntax    | Description           |
| --------- | --------------------- |
| # Heading | Creates a heading     |
| - item    | Creates a bullet list |

---

Above is a horizontal rule. Happy editing!
`
