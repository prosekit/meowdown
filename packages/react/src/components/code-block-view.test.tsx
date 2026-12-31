import '../testing/index.ts'

import { readClipboard } from '@meowdown/vitest/clipboard'
import { TextSelection } from '@prosekit/pm/state'
import type { EditorView } from '@prosekit/pm/view'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { hover, unhover } from '../testing/mouse.ts'

import { ProseKitEditor } from './prosekit-editor.tsx'
import type { EditorHandle } from './types.ts'

const selector = page.getByTestId('code-block-language')
const search = page.getByTestId('code-block-language-search')
const copyButton = page.getByTestId('code-block-copy')
const tokens = page.locate('.ProseMirror pre code span[style*="light-dark("]')

const CODE_BLOCK_MD = '```rust\nfn main() {}\n```'

describe('code block language selector', () => {
  it('shows the current language for a code block', async () => {
    await render(<ProseKitEditor initialMarkdown={CODE_BLOCK_MD} />)
    await expect.element(selector).toBeInTheDocument()
    await expect.element(selector).toHaveTextContent('Rust')
  })

  it('highlights the code block with syntax tokens', async () => {
    await render(<ProseKitEditor initialMarkdown={CODE_BLOCK_MD} />)
    await expect.element(tokens.first(), { timeout: 15000 }).toBeInTheDocument()
  })

  it('changes the language and round-trips it to markdown', async () => {
    const ref = createRef<EditorHandle>()
    await render(<ProseKitEditor ref={ref} initialMarkdown={CODE_BLOCK_MD} />)
    await expect.element(selector).toHaveTextContent('Rust')

    await hover(selector)
    await selector.click()
    await page.getByRole('option', { name: 'Python', exact: true }).click()

    await expect.element(selector).toHaveTextContent('Python')
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toContain('```python')
    })
  })

  it('filters the languages as the user types', async () => {
    await render(<ProseKitEditor initialMarkdown={CODE_BLOCK_MD} />)

    await hover(selector)
    await selector.click()
    await search.fill('python')

    await expect
      .element(page.getByRole('option', { name: 'Python', exact: true }))
      .toBeInTheDocument()
    await expect
      .element(page.getByRole('option', { name: 'Rust', exact: true }))
      .not.toBeInTheDocument()
  })

  it('lets the user set a language outside the list', async () => {
    const ref = createRef<EditorHandle>()
    await render(<ProseKitEditor ref={ref} initialMarkdown={CODE_BLOCK_MD} />)

    await hover(selector)
    await selector.click()
    await search.fill('mylang')
    await page.getByRole('option', { name: 'Use "mylang"', exact: true }).click()

    await expect.element(selector).toHaveTextContent('mylang')
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toContain('```mylang')
    })
  })

  it('copies the code block contents to the clipboard', async () => {
    await render(<ProseKitEditor initialMarkdown={CODE_BLOCK_MD} />)
    await expect.element(copyButton).toBeInTheDocument()

    await hover(copyButton)
    await copyButton.click()

    await expect.element(copyButton).toHaveAttribute('data-copied')

    expect((await readClipboard()).text).toBe('fn main() {}')
  })
})

const pmRoot = page.locate('.ProseMirror')
const menuButton = page.getByTestId('code-block-menu')
const menuPopup = page.getByTestId('code-block-menu-popup')
const menuLanguageItem = page.getByTestId('code-block-menu-language')
const menuCopyItem = page.getByTestId('code-block-menu-copy')
const menuDeleteItem = page.getByTestId('code-block-menu-delete')

describe('code block menu', () => {
  async function setupCaretInCodeBlock() {
    const ref = createRef<EditorHandle>()
    await render(<ProseKitEditor ref={ref} initialMarkdown={CODE_BLOCK_MD} />)
    await expect.element(selector).toHaveTextContent('Rust')
    ref.current?.setSelection('end')
    ref.current?.focus()
    return ref
  }

  it('opens with Mod-/ and gives the focus back to the editor on Escape', async () => {
    const ref = await setupCaretInCodeBlock()

    await userEvent.keyboard('{ControlOrMeta>}/{/ControlOrMeta}')
    await expect.element(menuLanguageItem).toBeVisible()
    await expect.element(menuCopyItem).toBeVisible()
    await expect.element(menuPopup).toHaveFocus()

    await userEvent.keyboard('{Escape}')
    await expect.element(menuLanguageItem).not.toBeInTheDocument()
    await expect.element(pmRoot).toHaveFocus()

    await userEvent.keyboard('x')
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toContain('fn main() {}x')
    })
  })

  it('changes the language with the keyboard only', async () => {
    const ref = await setupCaretInCodeBlock()

    await userEvent.keyboard('{ControlOrMeta>}/{/ControlOrMeta}')
    await expect.element(menuLanguageItem).toBeVisible()
    await expect.element(menuPopup).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    await expect.element(menuLanguageItem).toHaveAttribute('data-highlighted')
    await userEvent.keyboard('{Enter}')

    await expect.element(search).toHaveFocus()
    await userEvent.keyboard('python')
    await expect
      .element(page.getByRole('option', { name: 'Python', exact: true }))
      .toHaveAttribute('data-highlighted')
    await userEvent.keyboard('{Enter}')

    await expect.element(selector).toHaveTextContent('Python')
    await expect.element(search).not.toBeInTheDocument()
    await expect.element(pmRoot).toHaveFocus()

    await userEvent.keyboard('x')
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toBe('```python\nfn main() {}x\n```\n')
    })
  })

  it('copies the code from the menu', async () => {
    await render(<ProseKitEditor initialMarkdown={CODE_BLOCK_MD} />)
    await expect.element(menuButton).toBeInTheDocument()

    await hover(menuButton)
    await menuButton.click()
    await menuCopyItem.click()

    await expect.element(menuCopyItem).not.toBeInTheDocument()
    await vi.waitFor(async () => {
      expect((await readClipboard()).text).toBe('fn main() {}')
    })
  })

  it('deletes the code block from the menu, and undo brings it back', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <ProseKitEditor ref={ref} initialMarkdown={`Before\n\n${CODE_BLOCK_MD}\n\nAfter`} />,
    )
    await expect.element(menuButton).toBeInTheDocument()

    await hover(menuButton)
    await menuButton.click()
    await menuDeleteItem.click()

    await expect.element(menuButton).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toBe('Before\n\nAfter\n')

    // The caret lands in the next block, in a focused editor.
    await expect.element(pmRoot).toHaveFocus()
    await userEvent.keyboard('x')
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toBe('Before\n\nxAfter\n')
    })

    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toBe(`Before\n\n${CODE_BLOCK_MD}\n\nAfter\n`)
    })
  })

  it('leaves an empty paragraph after deleting the only block', async () => {
    const ref = await setupCaretInCodeBlock()

    await userEvent.keyboard('{ControlOrMeta>}/{/ControlOrMeta}')
    await menuDeleteItem.click()

    await expect.element(menuButton).not.toBeInTheDocument()
    await expect.element(pmRoot).toHaveFocus()
    await userEvent.keyboard('x')
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toBe('x\n')
    })
  })

  it('offers no delete action in a read-only editor', async () => {
    await render(<ProseKitEditor initialMarkdown={CODE_BLOCK_MD} readOnly />)
    await expect.element(menuButton).toBeInTheDocument()

    await hover(menuButton)
    await menuButton.click()
    await expect.element(menuCopyItem).toBeVisible()
    await expect.element(menuDeleteItem).not.toBeInTheDocument()
  })

  it('opens the menu of the code block that holds the caret', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <ProseKitEditor ref={ref} initialMarkdown={'```rust\nfirst\n```\n\n```rust\nsecond\n```'} />,
    )
    const firstMenuButton = menuButton.nth(0)
    const secondMenuButton = menuButton.nth(1)
    await expect.element(secondMenuButton).toBeInTheDocument()

    ref.current?.setSelection('end')
    ref.current?.focus()
    await userEvent.keyboard('{ControlOrMeta>}/{/ControlOrMeta}')
    await expect.element(secondMenuButton).toHaveAttribute('data-popup-open')
    await expect.element(firstMenuButton).not.toHaveAttribute('data-popup-open')
    await userEvent.keyboard('{Escape}')
    await expect.element(menuLanguageItem).not.toBeInTheDocument()

    ref.current?.setSelection('start')
    ref.current?.focus()
    await userEvent.keyboard('{ControlOrMeta>}/{/ControlOrMeta}')
    await expect.element(firstMenuButton).toHaveAttribute('data-popup-open')
    await expect.element(secondMenuButton).not.toHaveAttribute('data-popup-open')
  })
})

const mathPreview = page.getByTestId('code-block-math-preview')
const mathSource = page.locate('.ProseMirror pre[data-language="math"]')

// The leading paragraph keeps the initial caret outside the math block; a
// document holding only the block would start with the caret inside it.
const MATH_BLOCK_MD = 'before\n\n$$\nE=mc^2\n$$'

describe('code block math preview', () => {
  it('shows only the rendered formula when the caret is outside', async () => {
    await render(<ProseKitEditor initialMarkdown={MATH_BLOCK_MD} />)
    await expect.element(mathPreview.locate('.katex')).toBeInTheDocument()
    await expect.element(mathPreview).toBeVisible()
    await expect.element(mathSource).not.toBeVisible()
  })

  it('shows the source above the preview once the caret enters', async () => {
    await render(<ProseKitEditor initialMarkdown={MATH_BLOCK_MD} />)
    await expect.element(mathPreview).toBeVisible()

    await mathPreview.click()

    await expect.element(mathSource).toBeVisible()
    await expect.element(mathPreview).toBeVisible()
    const source = mathSource.element()
    const preview = mathPreview.element()
    const position = source.compareDocumentPosition(preview)
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('updates the preview live while typing', async () => {
    await render(<ProseKitEditor initialMarkdown={'before\n\n$$\nE=m\n$$'} />)
    await mathPreview.click()
    await expect.element(mathSource).toBeVisible()

    await userEvent.keyboard('c')

    await expect.element(mathPreview).toMatchTextContent(/cE=m/)
  })

  it('renders a math fence with the same preview', async () => {
    await render(<ProseKitEditor initialMarkdown={'```math\nE=mc^2\n```'} />)
    await expect.element(mathPreview.locate('.katex')).toBeInTheDocument()
  })

  it('shows no preview for other languages', async () => {
    await render(<ProseKitEditor initialMarkdown={CODE_BLOCK_MD} />)
    await expect.element(page.locate('.ProseMirror pre[data-language="rust"]')).toBeVisible()
    await expect.element(mathPreview).not.toBeInTheDocument()
  })

  it('renders an error for invalid TeX without hiding the block', async () => {
    await render(<ProseKitEditor initialMarkdown={'$$\n\\frac{\n$$'} />)
    await expect.element(mathPreview.locate('.katex-error')).toBeInTheDocument()
  })

  it('keeps the source visible for an empty math block', async () => {
    await render(<ProseKitEditor initialMarkdown={'before\n\n$$\n$$'} />)
    await expect.element(mathSource).toBeVisible()
  })

  it('drops the preview and falls back to a backtick fence when the language changes', async () => {
    const ref = createRef<EditorHandle>()
    await render(<ProseKitEditor ref={ref} initialMarkdown={MATH_BLOCK_MD} />)
    await mathPreview.click()
    await expect.element(mathSource).toBeVisible()

    await selector.click()
    await page.getByRole('option', { name: 'Python', exact: true }).click()

    await expect.element(mathPreview).not.toBeInTheDocument()
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toContain('```python\nE=mc^2\n```')
    })
  })
})

const mermaidPreview = page.getByTestId('code-block-mermaid-preview')
const mermaidSource = page.locate('.ProseMirror pre[data-language="mermaid"]')

const MERMAID_BLOCK_MD = 'before\n\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```'

describe('code block Mermaid preview', () => {
  it('shows only a Flowchart preview when the caret is outside', async () => {
    await render(<ProseKitEditor initialMarkdown={MERMAID_BLOCK_MD} />)

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(mermaidPreview).toMatchTextContent('Start')
    await expect.element(mermaidSource).not.toBeVisible()
  })

  it('shows the source above the preview once the caret enters', async () => {
    await render(<ProseKitEditor initialMarkdown={MERMAID_BLOCK_MD} />)
    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()

    await mermaidPreview.click()

    await expect.element(mermaidSource).toBeVisible()
    await expect.element(mermaidPreview).toBeVisible()
    const source = mermaidSource.element()
    const preview = mermaidPreview.element()
    const position = source.compareDocumentPosition(preview)
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('updates the Flowchart preview live while typing', async () => {
    const ref = createRef<EditorHandle>()
    await render(<ProseKitEditor ref={ref} initialMarkdown={MERMAID_BLOCK_MD} />)
    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await mermaidPreview.click()
    ref.current?.setSelection('end')
    ref.current?.focus()
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard('  B --> Done')

    await expect.element(mermaidPreview).toMatchTextContent('Done')
  })

  it('renders a Sequence diagram', async () => {
    const markdown =
      'before\n\n```mermaid\nsequenceDiagram\n  Alice->>Bob: Hello Bob\n  Bob-->>Alice: Hello Alice\n```'
    await render(<ProseKitEditor initialMarkdown={markdown} />)

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(mermaidPreview).toMatchTextContent('Hello Bob')
    await expect.element(mermaidPreview).toMatchTextContent('Hello Alice')
  })

  it('renders a Mind map', async () => {
    const markdown =
      'before\n\n```mermaid\nmindmap\n  root((Reflect))\n    Notes\n      Backlinks\n    Sync\n```'
    await render(<ProseKitEditor initialMarkdown={markdown} />)

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(mermaidPreview).toMatchTextContent('Backlinks')
  })

  it('renders a Pie chart', async () => {
    const markdown =
      'before\n\n```mermaid\npie title Time spent\n  "Writing" : 45\n  "Reading" : 30\n```'
    await render(<ProseKitEditor initialMarkdown={markdown} />)

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(mermaidPreview).toMatchTextContent('Writing')
  })

  it('renders a Flowchart without a direction', async () => {
    const markdown = 'before\n\n```mermaid\nflowchart\n  A[Start] --> B[End]\n```'
    await render(<ProseKitEditor initialMarkdown={markdown} />)

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(mermaidPreview).toMatchTextContent('End')
  })

  it('keeps the source visible for an empty Mermaid block', async () => {
    await render(<ProseKitEditor initialMarkdown={'before\n\n```mermaid\n```'} />)

    await expect.element(mermaidSource).toBeVisible()
  })

  it('shows an editable error for unsupported syntax', async () => {
    await render(<ProseKitEditor initialMarkdown={'before\n\n```mermaid\nnot a diagram\n```'} />)
    await expect.element(mermaidPreview, { timeout: 15000 }).toMatchTextContent('No diagram type')
    await expect.element(mermaidPreview, { timeout: 15000 }).toHaveAttribute('data-error')
    await expect.element(mermaidSource).not.toBeVisible()

    await mermaidPreview.click()

    await expect.element(mermaidSource).toBeVisible()
  })

  it('drops the preview when the language changes', async () => {
    const ref = createRef<EditorHandle>()
    await render(<ProseKitEditor ref={ref} initialMarkdown={MERMAID_BLOCK_MD} />)
    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await mermaidPreview.click()

    await selector.click()
    await page.getByRole('option', { name: 'TypeScript', exact: true }).click()

    await expect.element(mermaidPreview).not.toBeInTheDocument()
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toContain(
        '```typescript\nflowchart LR\n  A[Start] --> B[End]\n```',
      )
    })
  })

  it('keeps hostile labels passive', async () => {
    const markdown =
      'before\n\n```mermaid\nflowchart LR\n  A["<script>alert(1)</script><img src=x onerror=alert(1)> & safe"] --> B\n```'
    await render(<ProseKitEditor initialMarkdown={markdown} />)

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(mermaidPreview.locate('script')).not.toBeInTheDocument()
    await expect.element(mermaidPreview.locate('img')).not.toBeInTheDocument()
    await expect.element(mermaidPreview.locate('[onerror]')).not.toBeInTheDocument()
  })

  it('drops click links', async () => {
    const markdown =
      'before\n\n```mermaid\nflowchart LR\n  A --> B\n  click A "javascript:alert(1)"\n  click B "https://example.com"\n```'
    await render(<ProseKitEditor initialMarkdown={markdown} />)

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(mermaidPreview.locate('a')).not.toBeInTheDocument()
  })

  it('drops remote images', async () => {
    const markdown =
      'before\n\n```mermaid\nflowchart LR\n  A@{ img: "https://example.com/a.png", label: "Picture" }\n```'
    await render(<ProseKitEditor initialMarkdown={markdown} />)

    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()
    await expect.element(mermaidPreview.locate('image')).not.toBeInTheDocument()
  })
})

describe('arrow keys next to a rendered block', () => {
  const MATH_SOURCE = '$$\nx^2\n$$'
  const MERMAID_SOURCE = '```mermaid\nflowchart LR\n  A --> B\n```'

  async function pressAndType(source: string, keys: string[]): Promise<string | undefined> {
    const ref = createRef<EditorHandle>()
    await render(
      <ProseKitEditor ref={ref} markMode="hide" initialMarkdown={`a\n\n${source}\n\nz`} />,
    )
    await expect.element(pmRoot.locate('pre')).not.toBeVisible()
    ref.current?.focus()
    for (const key of keys) await userEvent.keyboard(key)
    await userEvent.keyboard('q')
    return ref.current?.getMarkdown()
  }

  it('ArrowDown passes a math block', async () => {
    const markdown = await pressAndType(MATH_SOURCE, ['{ArrowDown}'])
    expect(markdown).toBe(`a\n\n${MATH_SOURCE}\n\nqz\n`)
  })

  it('ArrowRight passes a math block', async () => {
    const markdown = await pressAndType(MATH_SOURCE, ['{ArrowRight}', '{ArrowRight}'])
    expect(markdown).toBe(`a\n\n${MATH_SOURCE}\n\nqz\n`)
  })

  it('ArrowUp and ArrowLeft pass a math block', async () => {
    const markdown = await pressAndType(MATH_SOURCE, [
      '{ControlOrMeta>}{ArrowDown}{/ControlOrMeta}',
      '{ArrowUp}',
      '{ArrowDown}',
      '{ArrowLeft}',
      '{ArrowLeft}',
    ])
    expect(markdown).toBe(`aq\n\n${MATH_SOURCE}\n\nz\n`)
  })

  it('ArrowDown passes a Mermaid block', async () => {
    const markdown = await pressAndType(MERMAID_SOURCE, ['{ArrowDown}'])
    expect(markdown).toBe(`a\n\n${MERMAID_SOURCE}\n\nqz\n`)
  })

  it('ArrowRight passes a Mermaid block', async () => {
    const markdown = await pressAndType(MERMAID_SOURCE, ['{ArrowRight}', '{ArrowRight}'])
    expect(markdown).toBe(`a\n\n${MERMAID_SOURCE}\n\nqz\n`)
  })

  it('ArrowUp and ArrowLeft pass a Mermaid block', async () => {
    const markdown = await pressAndType(MERMAID_SOURCE, [
      '{ControlOrMeta>}{ArrowDown}{/ControlOrMeta}',
      '{ArrowUp}',
      '{ArrowDown}',
      '{ArrowLeft}',
      '{ArrowLeft}',
    ])
    expect(markdown).toBe(`aq\n\n${MERMAID_SOURCE}\n\nz\n`)
  })
})

describe('code block node selection', () => {
  const codeBlock = page.getByTestId('code-block')
  const dragHandle = page.getByTestId('block-handle-drag')

  it('outlines a math block selected with the block handle', async () => {
    await unhover()
    await render(<ProseKitEditor initialMarkdown={MATH_BLOCK_MD} />)
    await expect.element(mathPreview.locate('.katex')).toBeInTheDocument()

    await hover(mathPreview)
    await dragHandle.click()

    await expect.element(codeBlock).toHaveStyle({ outlineStyle: 'solid' })
  })

  it('outlines a Mermaid block selected with the block handle', async () => {
    await unhover()
    await render(<ProseKitEditor initialMarkdown={MERMAID_BLOCK_MD} />)
    await expect.element(mermaidPreview.locate('svg'), { timeout: 15000 }).toBeInTheDocument()

    await hover(mermaidPreview)
    await dragHandle.click()

    await expect.element(codeBlock).toHaveStyle({ outlineStyle: 'solid' })
  })
})

describe('typing over code block selections', () => {
  async function setupHighlightedCodeBlock(onDocChange?: VoidFunction) {
    const ref = createRef<EditorHandle>()
    await render(
      <ProseKitEditor ref={ref} initialMarkdown={CODE_BLOCK_MD} onDocChange={onDocChange} />,
    )
    // The bug only triggers once highlight token spans wrap the code text.
    await expect.element(tokens.first(), { timeout: 15000 }).toBeInTheDocument()
    const view = ref.current?.getEditor()?.view
    if (!view) throw new Error('editor not mounted')
    const codeStart = 1
    const codeEnd = codeStart + view.state.doc.child(0).content.size
    return { ref, view, codeStart, codeEnd }
  }

  function selectCodeRange(view: EditorView, anchor: number, head: number) {
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, anchor, head)))
    view.focus()
  }

  it('updates the markdown when typing at a caret', async () => {
    const { ref, view, codeEnd } = await setupHighlightedCodeBlock()
    selectCodeRange(view, codeEnd, codeEnd)
    await userEvent.keyboard('X')
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toContain('fn main() {}X')
    })
  })

  it('updates the markdown when typing over a partial selection', async () => {
    const { ref, view, codeStart, codeEnd } = await setupHighlightedCodeBlock()
    selectCodeRange(view, codeStart, codeEnd - 1)
    await userEvent.keyboard('X')
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toContain('```rust\nX}\n```')
    })
  })

  it('updates the markdown when typing over the full code text', async () => {
    const { ref, view, codeStart, codeEnd } = await setupHighlightedCodeBlock()
    selectCodeRange(view, codeStart, codeEnd)
    await userEvent.keyboard('X')
    await vi.waitFor(() => {
      expect(ref.current?.getMarkdown()).toContain('```rust\nX\n```')
    })
  })

  it('notifies onDocChange when typing over the full code text', async () => {
    const onDocChange = vi.fn()
    const { view, codeStart, codeEnd } = await setupHighlightedCodeBlock(onDocChange)
    selectCodeRange(view, codeStart, codeEnd)
    await userEvent.keyboard('X')
    await vi.waitFor(() => {
      expect(onDocChange).toHaveBeenCalled()
    })
  })
})

describe('code block spellcheck exemption', () => {
  const editorPre = pmRoot.locate('pre')

  it('keeps the pre exempt while the editor root has spellcheck on', async () => {
    await render(<ProseKitEditor initialMarkdown={CODE_BLOCK_MD} spellCheck />)
    await expect.element(pmRoot).toHaveAttribute('spellcheck', 'true')
    await expect.element(editorPre).toHaveAttribute('spellcheck', 'false')
    await expect.element(editorPre).toHaveAttribute('autocorrect', 'off')
    await expect.element(editorPre).toHaveAttribute('autocapitalize', 'off')
    await expect.element(editorPre).toHaveAttribute('writingsuggestions', 'false')
    expect(editorPre.element()).toHaveProperty('spellcheck', false)
  })
})
