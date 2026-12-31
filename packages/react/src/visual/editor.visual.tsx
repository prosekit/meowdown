import '../testing/index.ts'

import dedent from 'dedent'
import { createRef } from 'react'
import { expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { MarkdownEditor } from '../components/wordgard-editor.tsx'
import type { EditorHandle } from '../components/wordgard-editor.tsx'
import { unhover } from '../testing/mouse.ts'
import {
  createImageUrl,
  expectScreenshots,
  renderVisual,
  selectBlock,
  selectCells,
  selectText,
  selectTextMatch,
} from '../testing/visual.tsx'
import { createXPost } from '../testing/x-post-fixture.ts'
import { createYouTubeVideo } from '../testing/youtube-fixture.ts'

import {
  BLOCKQUOTE_MARKDOWN,
  PARAGRAPH_MARKDOWN,
  SCENARIOS,
  TABLE_MARKDOWN,
  type Scenario,
} from './scenarios.ts'

const editorRoot = page.locate('wg-content')

const IMAGE_URLS: Record<string, string> = {
  'landscape.svg': createImageUrl(480, 270, '#4f86c6'),
  'portrait.svg': createImageUrl(180, 260, '#c66f4f'),
  'square.svg': createImageUrl(160, 160, '#5aa469'),
}

function resolveImageUrl(src: string): string {
  return IMAGE_URLS[src] ?? src
}

const CODE_BLOCK_MARKDOWN = dedent`
  \`\`\`ts
  function greet(name: string): string | undefined | null | Promise<string> | Promise<undefined> | Promise<null> {
    return \`Hello, \${name}!\`
  }
  \`\`\`
`

const X_POST_MARKDOWN = '![](https://x.com/jack/status/20)'

const YOUTUBE_MARKDOWN = '![](https://www.youtube.com/watch?v=aqz-KE-bpKQ)'

const TEXT_IMAGE_MARKDOWN = 'Text before the image ![landscape](landscape.svg) and text after it.'

const IMAGE_ONLY_MARKDOWN = '![landscape](landscape.svg)'

async function waitForImages(count: number) {
  const images = editorRoot.locate('img')
  await expect.poll(() => images.elements().length).toBe(count)
  const elements = images
    .elements()
    .filter((element): element is HTMLImageElement => element instanceof HTMLImageElement)
  await Promise.all(elements.map((image) => image.decode()))
}

async function waitForCodeTokens() {
  await expect
    .element(editorRoot.locate('pre code span[style*="light-dark("]').first(), { timeout: 15000 })
    .toBeInTheDocument()
}

async function waitForXPost() {
  await expect
    .element(editorRoot.getByTestId('x-post-embed'))
    .toMatchTextContent('just setting up my twttr')
}

async function waitForYouTube() {
  await expect
    .element(editorRoot.getByTestId('youtube-video-embed'))
    .toMatchTextContent('Big Buck Bunny')
}

/**
 * Selects the whole landscape image source, which rings its preview.
 */
async function selectImage(handle: EditorHandle) {
  await waitForImages(1)
  selectTextMatch(handle, '![landscape](landscape.svg)')
}

interface EditorScenario extends Scenario {
  prepare?: (handle: EditorHandle) => void | Promise<void>
}

// Names are `<subject>` or `<subject>-<state>`, so keep-sorted puts every state
// of one subject together.
/// keep-sorted { "keys": ["name"] }
const EDITOR_SCENARIOS: EditorScenario[] = [
  {
    name: 'blockquote-node-selected',
    markdown: BLOCKQUOTE_MARKDOWN,
    prepare: async (handle) => {
      await selectBlock(handle, [0])
    },
  },
  {
    name: 'code-block-node-selected',
    markdown: CODE_BLOCK_MARKDOWN,
    prepare: async (handle) => {
      await waitForCodeTokens()
      await selectBlock(handle, [0])
    },
  },
  {
    name: 'code-block',
    markdown: CODE_BLOCK_MARKDOWN,
    prepare: async () => {
      await waitForCodeTokens()
    },
  },
  {
    name: 'heading-node-selected-between',
    markdown: dedent`
      Some text above.

      ## A selected heading

      Some text below.
    `,
    prepare: async (handle) => {
      await selectBlock(handle, [1])
    },
  },
  {
    name: 'heading-node-selected',
    markdown: '## A selected heading',
    prepare: async (handle) => {
      await selectBlock(handle, [0])
    },
  },
  {
    name: 'horizontal-rule-node-selected',
    markdown: '---',
    prepare: async (handle) => {
      await selectBlock(handle, [0])
    },
  },
  {
    name: 'image-in-text-image-selected',
    markdown: TEXT_IMAGE_MARKDOWN,
    prepare: async (handle) => {
      await selectImage(handle)
    },
  },
  {
    name: 'image-in-text-node-selected',
    markdown: TEXT_IMAGE_MARKDOWN,
    prepare: async (handle) => {
      await waitForImages(1)
      await selectBlock(handle, [0])
    },
  },
  {
    name: 'image-in-text',
    markdown: TEXT_IMAGE_MARKDOWN,
    prepare: async () => {
      await waitForImages(1)
    },
  },
  {
    name: 'image-only-image-selected',
    markdown: IMAGE_ONLY_MARKDOWN,
    prepare: async (handle) => {
      await selectImage(handle)
    },
  },
  {
    name: 'image-only-node-selected',
    markdown: IMAGE_ONLY_MARKDOWN,
    prepare: async (handle) => {
      await waitForImages(1)
      await selectBlock(handle, [0])
    },
  },
  {
    name: 'image-only',
    markdown: IMAGE_ONLY_MARKDOWN,
    prepare: async () => {
      await waitForImages(1)
    },
  },
  {
    name: 'images',
    markdown: dedent`
      ![portrait](portrait.svg) ![square](square.svg)

      ![landscape](landscape.svg) ![portrait](portrait.svg) ![square](square.svg)
    `,
    prepare: async () => {
      await waitForImages(5)
    },
  },
  {
    name: 'list-item-node-selected',
    markdown: dedent`
      - First item
      - Second item
      - Third item
    `,
    prepare: async (handle) => {
      await selectBlock(handle, [1])
    },
  },
  {
    name: 'list-nested-item-node-selected',
    markdown: dedent`
      - First item
      - Second item
        - Nested item
        - Another nested item
      - Third item
    `,
    prepare: async (handle) => {
      await selectBlock(handle, [1, 1])
    },
  },
  {
    name: 'list-text-selected',
    markdown: dedent`
      - [ ] First task
      - [x] Second task
        - [ ] Nested task
      - Bullet item

      A paragraph after the list.
    `,
    prepare: (handle) => {
      selectText(handle, 'task', 'after')
    },
  },
  {
    name: 'math-node-selected',
    markdown: dedent`
      \`\`\`math
      E = mc^2
      \`\`\`
    `,
    prepare: async (handle) => {
      const preview = editorRoot.getByTestId('code-block-math-preview')
      await expect.element(preview.locate('.katex')).toBeInTheDocument()
      await selectBlock(handle, [0])
    },
  },
  {
    name: 'paragraph-node-selected',
    markdown: PARAGRAPH_MARKDOWN,
    prepare: async (handle) => {
      await selectBlock(handle, [0])
    },
  },
  {
    name: 'paragraph-text-selected',
    markdown: 'Meowdown is a hybrid live-preview Markdown editor with **bold** and *italic* text.',
    prepare: (handle) => {
      selectText(handle, 'live-preview', ' editor')
    },
  },
  {
    name: 'slash-menu',
    markdown: 'Type a slash below.\n\n',
    prepare: async () => {
      await editorRoot.locate('p').last().click()
      await userEvent.keyboard('/')
      await expect.element(page.getByTestId('slash-menu')).toBeVisible()
    },
  },
  {
    name: 'table-cells-all-selected',
    markdown: `select all cells\n\n${TABLE_MARKDOWN}`,
    prepare: async (handle) => {
      await selectCells(handle, [0, 0], [3, 2])
    },
  },
  {
    name: 'table-cells-block-selected',
    markdown: `select table block\n\n${TABLE_MARKDOWN}`,
    prepare: async (handle) => {
      await selectCells(handle, [1, 1], [2, 2])
    },
  },
  {
    name: 'table-cells-column-selected',
    markdown: `select table column\n\n${TABLE_MARKDOWN}`,
    prepare: async (handle) => {
      await selectCells(handle, [0, 1], [3, 1])
    },
  },
  {
    name: 'table-cells-row-selected',
    markdown: `select table row\n\n${TABLE_MARKDOWN}`,
    prepare: async (handle) => {
      await selectCells(handle, [2, 0], [2, 2])
    },
  },
  {
    name: 'table-node-selected',
    markdown: `select table node\n\n${TABLE_MARKDOWN}`,
    prepare: async (handle) => {
      await selectBlock(handle, [1])
    },
  },
  {
    name: 'task-list-item-node-selected',
    markdown: dedent`
      - [ ] First task
      - [x] Second task
      - [ ] Third task
    `,
    prepare: async (handle) => {
      await selectBlock(handle, [1])
    },
  },
  {
    name: 'x-post-node-selected',
    markdown: X_POST_MARKDOWN,
    prepare: async (handle) => {
      await waitForXPost()
      await selectBlock(handle, [0])
    },
  },
  {
    name: 'x-post',
    markdown: dedent`
      An X post:

      ${X_POST_MARKDOWN}
    `,
    prepare: async () => {
      await waitForXPost()
    },
  },
  {
    name: 'youtube-node-selected',
    markdown: YOUTUBE_MARKDOWN,
    prepare: async (handle) => {
      await waitForYouTube()
      await selectBlock(handle, [0])
    },
  },
  {
    name: 'youtube',
    markdown: dedent`
      A YouTube video:

      ${YOUTUBE_MARKDOWN}
    `,
    prepare: async () => {
      await waitForYouTube()
    },
  },
]

const scenarios: EditorScenario[] = [...SCENARIOS, ...EDITOR_SCENARIOS]

for (const scenario of scenarios) {
  it(scenario.name, async () => {
    await unhover()
    const ref = createRef<EditorHandle>()
    await renderVisual(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown={scenario.markdown}
        resolveImageUrl={resolveImageUrl}
        resolveXPost={() => createXPost()}
        resolveYouTubeVideo={() => createYouTubeVideo()}
      />,
    )
    await expect.element(editorRoot).toBeVisible()
    const handle = ref.current
    if (!handle) throw new Error('editor not mounted')
    await scenario.prepare?.(handle)
    await expectScreenshots(scenario.name)
  })
}
