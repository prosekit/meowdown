export const TARGETS = {
  plain: 'targetplain',
  marks: 'targetmarks',
  listItem: 'targetlist',
  tableCell: 'targettable',
  codeBlock: 'targetcode',
  enter: 'targetenter',
  backspace: 'targetbackspace',
} as const

const BACKSPACE_FILLER = 'some plain words that the backspace key removes again '.repeat(3)

const TARGET_SECTION: readonly string[] = [
  `A plain paragraph in the middle of the document that ends with ${TARGETS.plain}`,
  `Marks *one* and **two** and ~~three~~ and \`four\` and [five](https://example.test/5) and [[Six]] and ***seven*** ${TARGETS.marks} then *eight* and **nine** and ~~ten~~ and \`eleven\` and [twelve](https://example.test/12) and [[Thirteen]] and #tag.`,
  `- a first item\n- an item that ends with ${TARGETS.listItem}\n- a last item`,
  `| Name | Value |\n| --- | --- |\n| one | ${TARGETS.tableCell} |\n| two | 2 |`,
  `\`\`\`js\nconst first = 1\nconst second = 2 // ${TARGETS.codeBlock}\nconsole.log(first + second)\n\`\`\``,
  `A paragraph for the Enter key that ends with ${TARGETS.enter}`,
  `A paragraph for the Backspace key. ${BACKSPACE_FILLER}${TARGETS.backspace}`,
]

interface Chunk {
  markdown: string
  blocks: number
}

function buildSection(index: number): Chunk[] {
  return [
    { blocks: 1, markdown: `## Section ${index} with a **bold** word` },
    {
      blocks: 1,
      markdown: `Paragraph ${index} has *italic*, **bold**, ~~strike~~, \`code\`, a [link](https://example.test/${index}), and a [[Note ${index}]] wikilink in the middle of some ordinary text.`,
    },
    {
      blocks: 1,
      markdown: `This is a plain paragraph with number ${index}. It has no inline syntax, only a few sentences of text. The text is long enough to wrap to a second line in the editor at the usual width.`,
    },
    {
      blocks: 5,
      markdown: [
        `- Item ${index} with **bold** text`,
        `  - Nested item with a [[Page ${index}]]`,
        `    - Deep item with \`code\``,
        `  - Another nested item`,
        `- Last item`,
      ].join('\n'),
    },
    {
      blocks: 3,
      markdown: `- [ ] Open task ${index}\n- [x] Done task with *emphasis*\n- [ ] Task with a [link](https://example.test/task/${index})`,
    },
    { blocks: 1, markdown: `### Subsection ${index}` },
    {
      blocks: 2,
      markdown: `1. First ordered item ${index}\n2. Second ordered item`,
    },
    {
      blocks: 1,
      markdown: `| Key | Value | Note |\n| --- | :-: | --- |\n| a${index} | **1** | plain |\n| b${index} | \`2\` | [[Cell ${index}]] |`,
    },
    {
      blocks: 1,
      markdown: `\`\`\`ts\nexport function compute${index}(value: number): number {\n  const result = value * ${index}\n  return result + 1\n}\n\`\`\``,
    },
    { blocks: 1, markdown: `> A quote with *emphasis* and number ${index}.` },
    {
      blocks: 1,
      markdown: `Another paragraph with **bold *nested italic* text**, a tag #topic${index % 50}, and an autolink https://example.test/page/${index} at the end.`,
    },
  ]
}

/**
 * Build a mixed document of about `size` blocks. A list item, a table, and a
 * code block count as one block each. The target blocks are in the middle.
 */
export function buildMarkdown(size: number): string {
  const parts: string[] = []
  let blocks = 0
  let hasTargets = false
  for (let index = 1; blocks < size; index++) {
    for (const chunk of buildSection(index)) {
      parts.push(chunk.markdown)
      blocks += chunk.blocks
    }
    if (!hasTargets && blocks >= size / 2) {
      parts.push(...TARGET_SECTION)
      hasTargets = true
    }
  }
  return parts.join('\n\n') + '\n'
}
