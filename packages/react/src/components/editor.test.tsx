import '../testing/index.ts'

import { getEditorConfig, isNodeOfType } from '@meowdown/core'
import { dropFiles } from '@meowdown/vitest/file-events'
import { noop } from '@ocavue/utils'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import type { Wordgard } from 'wordgard/editor'

import { ATOM_VIEW_CONTENT_CLASS, CONTENT_CLASS } from '../class-names.ts'
import { useEditor } from '../hooks/use-editor.tsx'
import { resolveWikilinkAlias } from '../testing/resolve-wikilink-alias.ts'
import { createXPost } from '../testing/x-post-fixture.ts'
import { createYouTubeVideo } from '../testing/youtube-fixture.ts'

import { MarkdownEditor } from './editor.tsx'
import type { EditorHandle } from './types.ts'

const pmRoot = page.locate('.ProseMirror')

function pasteText(view: Wordgard, text: string): void {
  const clipboardData = new DataTransfer()
  clipboardData.setData('text/plain', text)
  view.contentDOM.dispatchEvent(
    new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
  )
}

// Renders only when it sits inside the editor's context; `useEditor`
// throws otherwise.
function EditorProbe() {
  const editor = useEditor()
  return <span data-testid="probe">{editor ? 'has-editor' : 'no-editor'}</span>
}

describe('MarkdownEditor', () => {
  it('renders an editor in focus mode by default', async () => {
    const screen = await render(<MarkdownEditor initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'focus')
  })

  it('keeps block-looking source in one paragraph through the handle', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor handleRef={ref} singleParagraph initialMarkdown={'# literal\n**bold**'} />,
    )
    expect(ref.current?.getMarkdown()).toBe('# literal\n**bold**')
    expect(ref.current?.getEditor()?.state.doc.content[0].type.name).toBe('paragraph')
    ref.current?.setMarkdown('+ literal\nnext')
    expect(ref.current?.getMarkdown()).toBe('+ literal\nnext')
    expect(ref.current?.getEditor()?.state.doc.content.length).toBe(1)
  })

  it('keeps the editor instance when switching among rich modes', async () => {
    const screen = await render(<MarkdownEditor mode="focus" />)

    await pmRoot.click()
    await userEvent.keyboard('abc')

    await screen.rerender(<MarkdownEditor mode="show" />)
    await expect.element(screen.getByText('abc')).toBeInTheDocument()
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'show')
  })

  it('notifies onDocChange and exposes markdown via the ref', async () => {
    const onDocChange = vi.fn()
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor
        handleRef={ref}
        mode="focus"
        initialMarkdown="Hello"
        onDocChange={onDocChange}
      />,
    )
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toBe('Hello\n')

    await pmRoot.click()
    await userEvent.keyboard('1')
    await vi.waitFor(() => {
      expect(onDocChange).toHaveBeenCalled()
    })
    expect(ref.current?.getMarkdown()).toContain('1')
  })

  it('replaces content via setMarkdown', async () => {
    const onDocChange = vi.fn()
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor handleRef={ref} initialMarkdown="Old text" onDocChange={onDocChange} />,
    )
    await expect.element(screen.getByText('Old text')).toBeInTheDocument()

    ref.current?.setMarkdown('# New title')
    await expect.element(screen.getByText('New title')).toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toBe('# New title\n')
    // Programmatic setMarkdown is silent: the host that called it already knows.
    expect(onDocChange).not.toHaveBeenCalled()
  })

  it('reports the document and selection via getState', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()

    await pmRoot.click()
    await userEvent.keyboard('{End}')
    const [markdown, selection] = ref.current?.getState() ?? ['', null]
    expect(markdown).toBe('Hello\n')
    expect(selection).toMatchObject({ type: 'text', anchor: 6, head: 6 })
  })

  it('applies markdown and a selection hint via setState', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="hello" />)
    await expect.element(screen.getByText('hello')).toBeInTheDocument()

    await pmRoot.click()
    ref.current?.setState('ac', { type: 'text', anchor: 2, head: 2 })
    await expect.element(screen.getByText('ac')).toBeInTheDocument()

    await userEvent.keyboard('b')
    await expect.element(screen.getByText('abc')).toBeInTheDocument()
  })

  it('moves the cursor via a selection-only setState', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="ac" />)
    await expect.element(screen.getByText('ac')).toBeInTheDocument()

    await pmRoot.click()
    ref.current?.setState(undefined, { type: 'text', anchor: 2, head: 2 })
    await userEvent.keyboard('b')
    await expect.element(screen.getByText('abc')).toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toBe('abc\n')
  })

  it('reads and writes the selection via getSelection and setSelection', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="ac" />)
    await expect.element(screen.getByText('ac')).toBeInTheDocument()

    await pmRoot.click()
    ref.current?.setSelection({ type: 'text', anchor: 2, head: 2 })
    expect(ref.current?.getSelection()).toMatchObject({ type: 'text', anchor: 2, head: 2 })

    await userEvent.keyboard('b')
    await expect.element(screen.getByText('abc')).toBeInTheDocument()
  })

  it('supports start and end selection hints', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Hi" />)
    await expect.element(screen.getByText('Hi')).toBeInTheDocument()

    await pmRoot.click()
    ref.current?.setState(undefined, 'end')
    await userEvent.keyboard('!')
    await expect.element(screen.getByText('Hi!')).toBeInTheDocument()

    ref.current?.setState(undefined, 'start')
    await userEvent.keyboard('A')
    await expect.element(screen.getByText('AHi!')).toBeInTheDocument()
  })

  it('supports a function selection hint', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown={'Hi\n\nBye'} />)
    await expect.element(screen.getByText('Hi')).toBeInTheDocument()

    await pmRoot.click()
    ref.current?.setSelection((doc) => {
      const position = doc.content[0].length - 1
      return { type: 'text', anchor: position, head: position }
    })
    await userEvent.keyboard('!')
    await expect.element(screen.getByText('Hi!')).toBeInTheDocument()

    ref.current?.setSelection(() => 'end')
    await userEvent.keyboard('?')
    await expect.element(screen.getByText('Bye?')).toBeInTheDocument()
  })

  it('starts with the initialSelection', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown={'# Hello\n\nWorld'}
        initialSelection={(doc) => {
          const position = doc.content[0].length - 1
          return { type: 'text', anchor: position, head: position }
        }}
      />,
    )
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()
    expect(ref.current?.getSelection()).toMatchObject({ type: 'text', anchor: 6, head: 6 })

    ref.current?.focus()
    await userEvent.keyboard('!')
    await expect.element(screen.getByText('Hello!')).toBeInTheDocument()
  })

  it('clamps out-of-range selection hints without throwing', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Hi" />)
    await expect.element(screen.getByText('Hi')).toBeInTheDocument()

    await pmRoot.click()
    ref.current?.setState(undefined, { type: 'text', anchor: 9999, head: 9999 })
    await userEvent.keyboard('!')
    await expect.element(screen.getByText('Hi!')).toBeInTheDocument()

    ref.current?.setState(undefined, { type: 'text', anchor: -5, head: -5 })
    await userEvent.keyboard('A')
    await expect.element(screen.getByText('AHi!')).toBeInTheDocument()
  })

  it('round-trips the editor state through getState and setState', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="# Title" />)
    await expect.element(screen.getByText('Title')).toBeInTheDocument()

    const state = ref.current?.getState()
    ref.current?.setState(state?.[0], state?.[1])
    expect(ref.current?.getMarkdown()).toBe('# Title\n')
    expect(ref.current?.getState()).toEqual(state)
  })

  it('renders and round-trips reference links and images as source', async () => {
    const markdown =
      '[doc]: https://example.com/docs "Plan"\n\nRead [the plan][doc] and ![diagram][asset].\n\n[asset]: https://example.com/diagram.png'
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor handleRef={ref} initialMarkdown={markdown} resolveImageUrl={(src) => src} />,
    )

    await expect
      .element(pmRoot.getByText('the plan', { exact: false }))
      .toHaveAttribute('href', 'https://example.com/docs')
    await expect
      .element(page.getByAltText('diagram'))
      .toHaveAttribute('src', 'https://example.com/diagram.png')
    await expect.element(pmRoot).toMatchTextContent('[doc]: https://example.com/docs "Plan"')
    expect(ref.current?.getMarkdown()).toBe(markdown + '\n')
  })

  it('renders an image when resolveImageUrl returns a url', async () => {
    await render(
      <MarkdownEditor
        initialMarkdown="![pic](a.png)"
        resolveImageUrl={(src) => `https://cdn/${src}`}
      />,
    )
    await expect.element(page.getByAltText('pic')).toHaveAttribute('src', 'https://cdn/a.png')
  })

  it('does not render an image when resolveImageUrl returns undefined', async () => {
    await render(<MarkdownEditor initialMarkdown="![pic](a.png)" resolveImageUrl={noop} />)
    await expect.element(page.getByAltText('pic')).not.toBeInTheDocument()
  })

  it('renders a resolved wiki image and leaves an unresolved one literal', async () => {
    const resolveWikiEmbed = ({ target }: { target: string }) => {
      return target === 'photo.png' ? ({ kind: 'image' } as const) : undefined
    }
    await render(
      <MarkdownEditor
        initialMarkdown={'![[photo.png|Photo]] ![[ambiguous.png]]'}
        resolveWikiEmbed={resolveWikiEmbed}
        resolveImageUrl={(src) => `https://cdn/${src}`}
      />,
    )
    await expect.element(page.getByAltText('Photo')).toHaveAttribute('src', 'https://cdn/photo.png')
    await expect.element(pmRoot).toMatchTextContent('![[ambiguous.png]]')
  })

  it('resolves wikilink targets and labels through the host resolver', async () => {
    await render(
      <MarkdownEditor
        mode="hide"
        initialMarkdown="[[Tim MacCaw // Dad]] [[Tim MacCaw // Dad|Dad]]"
        resolveWikilink={(link) => {
          return resolveWikilinkAlias(link) ?? { display: link.target.split(' // ')[0] }
        }}
      />,
    )
    const labels = pmRoot.getByTestId('wikilink')
    await expect.element(labels.first()).toHaveTextContent('Tim MacCaw')
    await expect.element(labels.last()).toHaveTextContent('Dad')
  })

  it('embeds a pasted YouTube link by default', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        resolveImageUrl={(src) => src}
        resolveYouTubeVideo={() => createYouTubeVideo()}
      />,
    )
    await pmRoot.click()
    const view = ref.current?.getEditor()?.view
    if (!view) throw new Error('editor not mounted')
    pasteText(view, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ')
    await expect
      .element(pmRoot.getByTestId('youtube-video-embed'))
      .toMatchTextContent('Big Buck Bunny')
  })

  it('does not embed a pasted link when embedPaste is off', async () => {
    const url = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor handleRef={ref} resolveImageUrl={(src) => src} embedPaste={false} />,
    )
    await pmRoot.click()
    const view = ref.current?.getEditor()?.view
    if (!view) throw new Error('editor not mounted')
    pasteText(view, url)
    await expect.element(screen.getByText(url)).toBeInTheDocument()
    await expect.element(pmRoot.getByTestId('youtube-video-embed')).not.toBeInTheDocument()
  })

  it('starts a bullet on Enter after a heading when bulletAfterHeading is on', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} bulletAfterHeading initialMarkdown="# Title" />)
    await pmRoot.click()
    const view = ref.current?.getEditor()?.view
    if (!view) throw new Error('editor not mounted')
    const headingEnd = view.state.doc.content[0].length - 1
    view.dispatch({ selection: { anchor: headingEnd } })
    view.focus()
    await userEvent.keyboard('{Enter}')
    await expect.element(pmRoot.locate('[data-list-kind="bullet"]')).toBeInTheDocument()
  })

  it('deletes an empty first paragraph on Backspace when backspaceDeletesEmptyFirstBlock is on', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor handleRef={ref} backspaceDeletesEmptyFirstBlock initialMarkdown="foo" />,
    )
    await pmRoot.click()
    const view = ref.current?.getEditor()?.view
    if (!view) throw new Error('editor not mounted')
    view.dispatch({ selection: { anchor: 1 } })
    view.focus()
    await userEvent.keyboard('{Enter}')
    // Not ArrowUp: a native caret move reaches the editor state one
    // `selectionchange` later, which an immediate Backspace would outrun.
    view.dispatch({ selection: { anchor: 1 } })
    await userEvent.keyboard('{Backspace}')
    expect(ref.current?.getMarkdown()).toBe('foo\n')
  })

  it('uploads and inserts an image dropped from outside the editor', async () => {
    const onFilePaste = vi.fn(() => 'https://cdn/cat.png')
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="Drop zone"
        resolveImageUrl={(src) => src}
        onFilePaste={onFilePaste}
      />,
    )
    await expect.element(screen.getByText('Drop zone')).toBeInTheDocument()

    const view = ref.current?.getEditor()?.view
    if (!view) throw new Error('editor not mounted')
    // Simulate a Finder drop: a synthetic `drop` carrying an image File, aimed
    // at the paragraph so the drop indicator also claims the position.
    const file = new File(['cat'], 'cat.png', { type: 'image/png' })
    dropFiles(view, [file], 1)

    await vi.waitFor(() => expect(onFilePaste).toHaveBeenCalledWith(file))
    await vi.waitFor(() => expect(ref.current?.getMarkdown()).toContain('![](https://cdn/cat.png)'))
  })

  it('shows placeholder text in an empty editor and hides it once typed', async () => {
    const placeholder = page.locate('.prosekit-placeholder')
    await render(<MarkdownEditor placeholder="Write something" />)
    await expect.element(placeholder).toHaveAttribute('data-placeholder', 'Write something')

    await pmRoot.click()
    await userEvent.keyboard('hi')
    await expect.element(placeholder).not.toBeInTheDocument()
  })

  it('does not show the placeholder when the document is not empty', async () => {
    const placeholder = page.locate('.prosekit-placeholder')
    const screen = await render(
      <MarkdownEditor placeholder="Write something" initialMarkdown="hello" />,
    )
    await expect.element(screen.getByText('hello')).toBeInTheDocument()
    await expect.element(placeholder).not.toBeInTheDocument()
  })

  it('makes the rich editor read-only and restores it when toggled off', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Hi" readOnly />)
    await expect.element(screen.getByText('Hi')).toBeInTheDocument()
    await pmRoot.click()
    await userEvent.keyboard('X')
    expect(ref.current?.getMarkdown()).toBe('Hi\n')

    await screen.rerender(<MarkdownEditor handleRef={ref} initialMarkdown="Hi" readOnly={false} />)
    await pmRoot.click()
    await userEvent.keyboard('Y')
    expect(ref.current?.getMarkdown()).toContain('Y')
  })

  it('exposes the underlying editor on the handle', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Hi" />)
    await expect.element(screen.getByText('Hi')).toBeInTheDocument()
    expect(ref.current?.getEditor()).toBeTruthy()
    expect(ref.current?.getEditor()?.state.doc.textContent()).toBe('Hi')
  })

  it('applies editorClassName and wrapperClassName', async () => {
    await render(
      <MarkdownEditor
        initialMarkdown="Hi"
        editorClassName="test-editable"
        wrapperClassName="test-wrap"
      />,
    )
    await expect.element(pmRoot).toHaveClass('test-editable')
    await expect.element(page.locate('.test-wrap')).toBeInTheDocument()
  })

  // React's `className` is a whole-attribute write, so letting it own the
  // editable root would drop the `ProseMirror` class ProseMirror adds itself —
  // silently unstyling the whole editor until it remounts.
  it('keeps the ProseMirror class when editorClassName changes', async () => {
    const screen = await render(
      <MarkdownEditor initialMarkdown="A [[link]]" editorClassName="first" />,
    )
    await expect.element(pmRoot).toHaveClass(CONTENT_CLASS)
    await expect.element(pmRoot).toHaveClass('first')

    await screen.rerender(<MarkdownEditor initialMarkdown="A [[link]]" editorClassName="second" />)

    await expect.element(pmRoot).toHaveClass('ProseMirror')
    await expect.element(pmRoot).toHaveClass(CONTENT_CLASS)
    await expect.element(pmRoot).toHaveClass('second')
    await expect.element(pmRoot).not.toHaveClass('first')
  })

  // The regression the class loss caused: `.ProseMirror .md-atom-view-content`
  // is the only thing hiding a wikilink's raw `[[…]]` source.
  it('keeps wikilink source hidden across an editorClassName change', async () => {
    const source = page.locate(`.${ATOM_VIEW_CONTENT_CLASS}`)
    const screen = await render(
      <MarkdownEditor initialMarkdown="A [[link]]" mode="hide" editorClassName="first" />,
    )
    await expect.element(source).toHaveStyle({ fontSize: '0px' })

    await screen.rerender(
      <MarkdownEditor initialMarkdown="A [[link]]" mode="hide" editorClassName="second" />,
    )
    await expect.element(source).toHaveStyle({ fontSize: '0px' })
  })

  // The test browser forces `prefers-reduced-motion: reduce`, so override the
  // media query locally to exercise the real caret animation path.
  it('disables the caret glide with caretGlide={false}', async () => {
    const originalMatchMedia = window.matchMedia.bind(window)
    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
      return originalMatchMedia(query === '(prefers-reduced-motion: reduce)' ? 'not all' : query)
    })
    try {
      const ref = createRef<EditorHandle>()
      const screen = await render(
        <MarkdownEditor handleRef={ref} initialMarkdown="Hello world" initialSelection="end" />,
      )
      ref.current?.focus()
      const caret = page.getByTestId('virtual-caret')
      await expect.element(caret).toBeVisible()
      const caretElement = caret.element() as HTMLElement
      const animateSpy = vi.spyOn(caretElement, 'animate')

      await userEvent.keyboard('{ArrowLeft}')
      await expect.poll(() => animateSpy.mock.calls.length).toBeGreaterThanOrEqual(1)

      await screen.rerender(
        <MarkdownEditor
          handleRef={ref}
          initialMarkdown="Hello world"
          initialSelection="end"
          caretGlide={false}
        />,
      )
      await expect
        .poll(() => {
          const state = ref.current?.getEditor()?.state
          return state == null ? undefined : getEditorConfig(state).caretGlide
        })
        .toBe(false)
      animateSpy.mockClear()
      const beforeDisabled = caretElement.style.transform
      await userEvent.keyboard('{ArrowLeft}')
      await expect.poll(() => caretElement.style.transform).not.toBe(beforeDisabled)
      expect(animateSpy).not.toHaveBeenCalled()
    } finally {
      matchMediaSpy.mockRestore()
    }
  })

  it('renders children inside the editor context in rich modes', async () => {
    await render(
      <MarkdownEditor initialMarkdown="Hi">
        <EditorProbe />
      </MarkdownEditor>,
    )
    await expect.element(page.getByTestId('probe')).toHaveTextContent('has-editor')
  })

  it('calls onWikilinkClick when a rendered wiki link is clicked', async () => {
    const onWikilinkClick = vi.fn()
    const screen = await render(
      <MarkdownEditor initialMarkdown="see [[Note]] here" onWikilinkClick={onWikilinkClick} />,
    )
    await screen.getByTestId('wikilink').click()
    await vi.waitFor(() => {
      expect(onWikilinkClick).toHaveBeenCalledWith(expect.objectContaining({ target: 'Note' }))
    })
  })

  it('calls onImageClick when a rendered image is clicked', async () => {
    const onImageClick = vi.fn()
    const screen = await render(
      <MarkdownEditor
        initialMarkdown="![pic](https://example.com/a.png)"
        resolveImageUrl={(src) => src}
        onImageClick={onImageClick}
      />,
    )
    // The image never loads, so it keeps its minimum size, where the menu
    // button covers the center. Click its top-left corner instead.
    await screen.getByAltText('pic').click({ position: { x: 4, y: 4 } })
    await vi.waitFor(() => {
      expect(onImageClick).toHaveBeenCalledWith(
        expect.objectContaining({ src: 'https://example.com/a.png', alt: 'pic' }),
      )
    })
  })

  it('calls onLinkClick when a rendered Markdown link is clicked', async () => {
    const onLinkClick = vi.fn()
    const screen = await render(
      <MarkdownEditor
        initialMarkdown="see [Docs](https://example.com) here"
        onLinkClick={onLinkClick}
      />,
    )
    await screen.getByText('Docs', { exact: false }).click()
    await vi.waitFor(() => {
      expect(onLinkClick).toHaveBeenCalledWith(
        expect.objectContaining({ href: 'https://example.com' }),
      )
    })
  })

  it('calls onTagClick when a rendered tag is clicked', async () => {
    const onTagClick = vi.fn()
    const screen = await render(
      <MarkdownEditor initialMarkdown="see #hello here" onTagClick={onTagClick} />,
    )
    await screen.getByText('#hello').click()
    await vi.waitFor(() => {
      expect(onTagClick).toHaveBeenCalledWith(expect.objectContaining({ tag: 'hello' }))
    })
  })

  it('calls onExitBoundary with "up" when ArrowUp is pressed at the top', async () => {
    const onExitBoundary = vi.fn()
    const screen = await render(
      <MarkdownEditor initialMarkdown="only line" onExitBoundary={onExitBoundary} />,
    )
    await screen.getByText('only line').click()
    await userEvent.keyboard('{ArrowUp}')
    await vi.waitFor(() => {
      expect(onExitBoundary).toHaveBeenCalledWith(expect.objectContaining({ direction: 'up' }))
    })
  })

  it('does not call onExitBoundary from a middle paragraph', async () => {
    const onExitBoundary = vi.fn()
    const screen = await render(
      <MarkdownEditor initialMarkdown={'one\n\ntwo\n\nthree'} onExitBoundary={onExitBoundary} />,
    )
    await screen.getByText('two').click()
    await userEvent.keyboard('{ArrowUp}')
    expect(onExitBoundary).not.toHaveBeenCalled()
  })

  it('focuses and scrolls via the handle', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Hi" />)
    await expect.element(screen.getByText('Hi')).toBeInTheDocument()

    ref.current?.focus()
    ref.current?.scrollIntoView()
    await userEvent.keyboard('!')
    await expect.element(screen.getByText('!Hi')).toBeInTheDocument()
  })

  it('reveals a URL-decoded heading through the handle', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown={'# First\n\nBody\n\n## **Target Heading**\n\nTail'}
      />,
    )

    expect(ref.current?.revealHeading('#target%20heading')).toBe(true)
    const editor = ref.current?.getEditor()
    if (!editor) throw new Error('editor not mounted')
    expect(editor.state.sel.from.parent.type.name).toBe('heading')
    expect(editor.state.sel.from.parent.node.textContent()).toBe('**Target Heading**')
  })

  it('reveals GitHub-style heading slugs, including duplicate suffixes', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown={'## Target Heading!\n\nBody\n\n## Target Heading!'}
      />,
    )

    expect(ref.current?.revealHeading('#target-heading-1')).toBe(true)
    const editor = ref.current?.getEditor()
    if (!editor) throw new Error('editor not mounted')
    expect(editor.state.sel.from.parent.type.name).toBe('heading')
    expect(editor.state.sel.from.parent.before).toBe(
      editor.state.doc.content[0].length + editor.state.doc.content[1].length,
    )
  })

  it('reports a missing heading without moving the selection', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} initialMarkdown={'# First\n\nBody'} />)
    const before = ref.current?.getSelection()
    expect(ref.current?.revealHeading('#Missing')).toBe(false)
    expect(ref.current?.getSelection()).toEqual(before)
  })

  it('refreshes creation-time resolver output without changing Markdown or selection', async () => {
    const ref = createRef<EditorHandle>()
    let resolved = false
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="before ![[photo.png]] after"
        resolveWikiEmbed={() => (resolved ? { kind: 'image' } : undefined)}
        resolveImageUrl={(src) => `https://cdn.example/${src}`}
      />,
    )
    ref.current?.setSelection({ type: 'text', anchor: 3, head: 3 })
    const before = ref.current?.getState()
    const image = page.getByAltText('photo.png')
    await expect.element(image).not.toBeInTheDocument()

    resolved = true
    ref.current?.refreshMarkdownRendering()

    await expect.element(image).toBeInTheDocument()
    expect(ref.current?.getState()).toEqual(before)
  })
})

describe('X post embed props', () => {
  it('renders a saved tweet as an X post card', async () => {
    await render(
      <MarkdownEditor
        mode="hide"
        initialMarkdown="![](https://x.com/jack/status/20)"
        resolveXPost={() => createXPost()}
      />,
    )
    const card = pmRoot.getByTestId('x-post-embed').locate('[data-meowdown-embed="x"]')
    await expect.element(card).toMatchTextContent('just setting up my twttr')
  })
})

describe('file pill props', () => {
  const claimAssets = ({ href }: { href: string }) => href.startsWith('assets/')

  it('renders a claimed link as a pill with its resolved size and reports clicks', async () => {
    const onFileClick = vi.fn()
    await render(
      <MarkdownEditor
        mode="hide"
        initialMarkdown="[report.pdf](assets/report.pdf)"
        resolveFileLink={claimAssets}
        resolveFileInfo={() => Promise.resolve({ size: 1_400_000 })}
        onFileClick={onFileClick}
      />,
    )
    const pill = pmRoot.getByTestId('file-pill')
    await expect.element(pill).toMatchTextContent('report.pdf')
    await expect.element(pmRoot.getByTestId('file-pill-size')).toHaveTextContent('1.4 MB')
    await userEvent.click(pill)
    await vi.waitFor(() => {
      expect(onFileClick).toHaveBeenCalledWith(
        expect.objectContaining({ href: 'assets/report.pdf', name: 'report.pdf' }),
      )
    })
  })

  it('renders a pasted file as a pill once onFilePaste persists it', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        mode="hide"
        resolveFileLink={claimAssets}
        onFilePaste={(file) => `assets/${file.name}`}
      />,
    )
    const view = ref.current!.getEditor()!.view
    dropFiles(view, [new File(['%PDF'], 'report.pdf', { type: 'application/pdf' })], 1)
    await expect.element(pmRoot.getByTestId('file-pill')).toHaveTextContent('report.pdf')
    expect(ref.current!.getMarkdown()).toBe('[report.pdf](assets/report.pdf)\n')
  })

  it('leaves links as links without resolveFileLink', async () => {
    await render(<MarkdownEditor mode="hide" initialMarkdown="[report.pdf](assets/report.pdf)" />)
    await expect.element(pmRoot.getByRole('link')).toBeInTheDocument()
    expect(pmRoot.getByTestId('file-pill').query()).toBeNull()
  })
})

describe('editor root attributes', () => {
  it('applies and updates the spellCheck prop', async () => {
    const screen = await render(<MarkdownEditor spellCheck />)
    await expect.element(pmRoot).toHaveAttribute('spellcheck', 'true')
    await screen.rerender(<MarkdownEditor spellCheck={false} />)
    await expect.element(pmRoot).toHaveAttribute('spellcheck', 'false')
  })

  it('applies and removes the writingSuggestions prop', async () => {
    const screen = await render(<MarkdownEditor writingSuggestions={false} />)
    await expect.element(pmRoot).toHaveAttribute('writingsuggestions', 'false')
    await screen.rerender(<MarkdownEditor />)
    await expect.element(pmRoot).not.toHaveAttribute('writingsuggestions')
  })

  it('applies and removes the autoCorrect prop', async () => {
    const screen = await render(<MarkdownEditor autoCorrect={false} />)
    await expect.element(pmRoot).toHaveAttribute('autocorrect', 'off')
    await screen.rerender(<MarkdownEditor />)
    await expect.element(pmRoot).not.toHaveAttribute('autocorrect')
  })

  it('applies and removes the autoCapitalize prop', async () => {
    const screen = await render(<MarkdownEditor autoCapitalize="words" />)
    await expect.element(pmRoot).toHaveAttribute('autocapitalize', 'words')
    await screen.rerender(<MarkdownEditor />)
    await expect.element(pmRoot).not.toHaveAttribute('autocapitalize')
  })

  it('applies and removes the enterKeyHint prop', async () => {
    const screen = await render(<MarkdownEditor enterKeyHint="done" />)
    await expect.element(pmRoot).toHaveAttribute('enterkeyhint', 'done')
    await screen.rerender(<MarkdownEditor />)
    await expect.element(pmRoot).not.toHaveAttribute('enterkeyhint')
  })

  it('applies and removes the dir prop', async () => {
    const screen = await render(<MarkdownEditor dir="rtl" />)
    await expect.element(pmRoot).toHaveAttribute('dir', 'rtl')
    await screen.rerender(<MarkdownEditor />)
    await expect.element(pmRoot).not.toHaveAttribute('dir')
  })

  it('applies and removes the lang prop', async () => {
    const screen = await render(<MarkdownEditor lang="ar" />)
    await expect.element(pmRoot).toHaveAttribute('lang', 'ar')
    await screen.rerender(<MarkdownEditor />)
    await expect.element(pmRoot).not.toHaveAttribute('lang')
  })

  it('applies and removes the ariaLabel prop', async () => {
    const screen = await render(<MarkdownEditor ariaLabel="Note" />)
    await expect.element(pmRoot).toHaveAttribute('aria-label', 'Note')
    await screen.rerender(<MarkdownEditor />)
    await expect.element(pmRoot).not.toHaveAttribute('aria-label')
  })
})

it('queries visual textblock boundaries through the editor handle', async () => {
  const ref = createRef<EditorHandle>()
  const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown={'first\nsecond'} />)
  await expect.element(screen.getByText('first', { exact: false })).toBeInTheDocument()
  await vi.waitFor(() => expect(ref.current?.getEditor()?.mounted).toBe(true))
  ref.current?.setSelection('start')
  expect(ref.current?.isAtTextblockBoundary('up')).toBe(true)
  expect(ref.current?.isAtTextblockBoundary('down')).toBe(false)
  ref.current?.setSelection('end')
  expect(ref.current?.isAtTextblockBoundary('down')).toBe(true)
  expect(ref.current?.isAtTextblockBoundary('up')).toBe(false)
  const handle = ref.current
  await screen.unmount()
  expect(handle?.isAtTextblockBoundary('up')).toBe(false)
})

describe('editor layout', () => {
  it('wraps a long line of words', async () => {
    await render(<MarkdownEditor initialMarkdown={'wonderful '.repeat(60).trim()} />)
    const paragraph = pmRoot.locate('p').element()
    const lineHeight = Number.parseFloat(getComputedStyle(paragraph).lineHeight)
    expect(paragraph.getBoundingClientRect().height).toBeGreaterThan(lineHeight * 2)
    expect(pmRoot.element().scrollWidth).toBe(pmRoot.element().clientWidth)
  })

  it('wraps a long word without spaces', async () => {
    await render(<MarkdownEditor initialMarkdown={'wonderful'.repeat(60)} />)
    const paragraph = pmRoot.locate('p').element()
    const lineHeight = Number.parseFloat(getComputedStyle(paragraph).lineHeight)
    expect(paragraph.getBoundingClientRect().height).toBeGreaterThan(lineHeight * 2)
    expect(pmRoot.element().scrollWidth).toBe(pmRoot.element().clientWidth)
  })

  it('fills a tall host with the editable area', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <div data-testid="host" style={{ display: 'flex', flexDirection: 'column', height: 400 }}>
        <MarkdownEditor handleRef={ref} initialMarkdown="Hi" />
      </div>,
    )
    const host = page.getByTestId('host').element().getBoundingClientRect()
    const content = pmRoot.element().getBoundingClientRect()
    expect(content.top).toBe(host.top)
    expect(content.bottom).toBe(host.bottom)

    await pmRoot.click({ position: { x: 100, y: 390 } })
    await userEvent.keyboard('!')
    expect(ref.current?.getMarkdown()).toBe('Hi!\n')
  })

  it('fills a host that has only a minimum height', async () => {
    await render(
      <div data-testid="host" style={{ display: 'flex', flexDirection: 'column', minHeight: 400 }}>
        <MarkdownEditor initialMarkdown="Hi" />
      </div>,
    )
    const host = page.getByTestId('host').element().getBoundingClientRect()
    const content = pmRoot.element().getBoundingClientRect()
    expect(host.height).toBe(400)
    expect(content.top).toBe(host.top)
    expect(content.bottom).toBe(host.bottom)
  })

  it('lets a class on the editable element set its minimum height', async () => {
    await render(
      <>
        <style>{'.test-tall { min-height: 100px; }'}</style>
        <MarkdownEditor initialMarkdown="" editorClassName="test-tall" />
      </>,
    )
    await expect.element(pmRoot).toHaveClass('test-tall')
    expect(getComputedStyle(pmRoot.element()).minHeight).toBe('100px')
    expect(pmRoot.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(100)
  })

  it('shows no focus outline in a read-only editor', async () => {
    await render(<MarkdownEditor initialMarkdown="Hi" readOnly />)
    await pmRoot.click()
    // A key press turns on `:focus-visible`.
    await userEvent.keyboard('{ArrowRight}')
    const surface = page.locate('.meowdown').element()
    const outlined = [surface, ...surface.querySelectorAll('*')].filter((element) => {
      return getComputedStyle(element).outlineStyle !== 'none'
    })
    expect(outlined).toEqual([])
  })

  // A flex container lays out the whole document twice for each change.
  it('keeps the document in a block container', async () => {
    await render(<MarkdownEditor initialMarkdown="Hi" />)
    await expect.element(pmRoot).toBeVisible()
    expect(getComputedStyle(pmRoot.element().parentElement!).display).toBe('block')
  })
})

describe('isAtTextblockBoundary', () => {
  const directions = ['up', 'down', 'left', 'right', 'backward', 'forward'] as const

  async function setupBoundaries(markdown: string) {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} initialMarkdown={markdown} />)
    await expect.element(pmRoot.locate('p').first()).toBeVisible()
    const handle = ref.current!
    handle.focus()
    return {
      getBoundaries: (pos: number) => {
        handle.setSelection({ type: 'text', anchor: pos, head: pos })
        return directions.filter((direction) => handle.isAtTextblockBoundary(direction))
      },
    }
  }

  it('reports every direction in a one-line paragraph', async () => {
    const { getBoundaries } = await setupBoundaries('before\n\nhello\n\nafter')
    // "hello" starts at 9 and ends at 14.
    expect(getBoundaries(9)).toEqual(['up', 'down', 'left', 'backward'])
    expect(getBoundaries(11)).toEqual(['up', 'down'])
    expect(getBoundaries(14)).toEqual(['up', 'down', 'right', 'forward'])
  })

  it('reports every direction in a soft-wrapped paragraph', async () => {
    const text = 'wonderful '.repeat(60).trim()
    const { getBoundaries } = await setupBoundaries(`before\n\n${text}\n\nafter`)
    const start = 9
    const end = start + text.length
    expect(getBoundaries(start)).toEqual(['up', 'left', 'backward'])
    expect(getBoundaries(start + 300)).toEqual([])
    expect(getBoundaries(end)).toEqual(['down', 'right', 'forward'])
  })
})

describe('search through the handle', () => {
  async function setupSearch() {
    const ref = createRef<EditorHandle>()
    const onSearchChange = vi.fn()
    const renderElement = (searchQuery: string) => (
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown={'cat dog\n\ncat\n\nbird cat'}
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
      />
    )
    const screen = await render(renderElement(''))
    await screen.rerender(renderElement('cat'))
    await vi.waitFor(() => {
      expect(onSearchChange).toHaveBeenLastCalledWith({ active: 1, total: 3 })
    })
    return { handle: ref.current!, onSearchChange }
  }

  it('selects the next match and wraps at the document end', async () => {
    const { handle, onSearchChange } = await setupSearch()
    expect(handle.getSelection()).toMatchObject({ type: 'text', anchor: 1, head: 4 })
    handle.findNext()
    expect(handle.getSelection()).toMatchObject({ type: 'text', anchor: 10, head: 13 })
    handle.findNext()
    expect(handle.getSelection()).toMatchObject({ type: 'text', anchor: 20, head: 23 })
    expect(onSearchChange).toHaveBeenLastCalledWith({ active: 3, total: 3 })
    handle.findNext()
    expect(handle.getSelection()).toMatchObject({ type: 'text', anchor: 1, head: 4 })
    expect(onSearchChange).toHaveBeenLastCalledWith({ active: 1, total: 3 })
  })

  it('selects the previous match and wraps at the document start', async () => {
    const { handle, onSearchChange } = await setupSearch()
    handle.findPrevious()
    expect(handle.getSelection()).toMatchObject({ type: 'text', anchor: 20, head: 23 })
    expect(onSearchChange).toHaveBeenLastCalledWith({ active: 3, total: 3 })
    handle.findPrevious()
    expect(handle.getSelection()).toMatchObject({ type: 'text', anchor: 10, head: 13 })
    expect(onSearchChange).toHaveBeenLastCalledWith({ active: 2, total: 3 })
  })
})

describe('selection hints for cells and the whole document', () => {
  it('restores an all selection', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} initialMarkdown={'One\n\nTwo'} />)
    ref.current?.focus()
    ref.current?.setSelection({ type: 'all', anchor: 0, head: 0 })
    expect(ref.current?.getSelection()).toEqual({ type: 'all' })
    await userEvent.keyboard('{Backspace}')
    expect(ref.current?.getMarkdown().trim()).toBe('')
  })

  it('restores a cell selection', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown={'| a | b |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |'}
      />,
    )
    const cells: number[] = []
    const { doc } = ref.current!.getEditor()!.state
    doc.iterate((node, pos) => {
      if (isNodeOfType(node, 'tableCell')) cells.push(pos)
    })
    ref.current?.focus()
    const selection = { type: 'cell', anchor: cells[0], head: cells[2] }
    ref.current?.setSelection(selection)
    expect(ref.current?.getSelection()).toEqual(selection)
    const selectedCells = pmRoot.locate('.wg-selected-cell')
    await expect.element(selectedCells).toHaveLength(2)
    await expect.element(selectedCells.first()).toHaveTextContent('1')
    await expect.element(selectedCells.last()).toHaveTextContent('3')

    const state = ref.current?.getState()
    ref.current?.setSelection('start')
    ref.current?.setState(state?.[0], state?.[1])
    expect(ref.current?.getSelection()).toEqual(selection)

    await userEvent.keyboard('{Backspace}')
    expect(ref.current?.getMarkdown()).toBe('| a | b |\n| --- | --- |\n|  | 2 |\n|  | 4 |\n')
  })
})
