import {
  getCaretCodeBlock,
  setCodeBlockAttrs,
  type CodeBlockAttrs,
  type TypedEditor,
} from '@meowdown/core'
import { useCallback, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Plot } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

import {
  getCodeBlockIdentities,
  getCodeBlockPosition,
  getCodeBlockViewComponent,
  type CodeBlockIdentity,
  type CodeBlockViewComponent,
} from '../extensions/code-block-view.ts'
import { useEditor, useEditorDerivedValue } from '../hooks/use-editor.tsx'

function getMountedView(editor: TypedEditor): Wordgard | undefined {
  return editor.mounted ? editor.view : undefined
}

interface CodeBlockContentProps {
  identity: CodeBlockIdentity
  Component: CodeBlockViewComponent
}

function CodeBlockContent({ identity, Component }: CodeBlockContentProps): ReactNode {
  const editor = useEditor()

  const getPos = useCallback(() => getCodeBlockPosition(editor.state, identity), [editor, identity])

  const getNode = useCallback((): Plot | undefined => {
    const position = getPos()
    const node = position == null ? undefined : editor.state.doc.nodeAt(position)
    return node?.isPlot ? node : undefined
  }, [editor, getPos])

  const getCaretInside = useCallback((): boolean => {
    const caretBlock = getCaretCodeBlock(editor.state)
    return caretBlock != null && caretBlock.before === getPos()
  }, [editor, getPos])

  const getSelected = useCallback((): boolean => {
    const { selection } = editor.state
    return selection instanceof GardSelection.Node && selection.from === getPos()
  }, [editor, getPos])

  const setAttrs = useCallback(
    (attrs: Partial<CodeBlockAttrs>) => {
      const position = getPos()
      if (position != null) editor.exec(setCodeBlockAttrs(attrs, position))
    },
    [editor, getPos],
  )

  const setSourceHidden = useCallback(
    (hidden: boolean) => {
      identity.container.toggleAttribute('data-source-hidden', hidden)
    },
    [identity],
  )

  const view = useEditorDerivedValue(getMountedView)
  const node = useEditorDerivedValue(getNode)
  const caretInside = useEditorDerivedValue(getCaretInside)
  const selected = useEditorDerivedValue(getSelected)
  if (!view || !node) return null

  const { language } = node.tag.param as CodeBlockAttrs
  return (
    <Component
      view={view}
      node={node}
      language={language ?? ''}
      code={node.textContent()}
      selected={selected}
      caretInside={caretInside}
      setAttrs={setAttrs}
      getPos={getPos}
      setSourceHidden={setSourceHidden}
    />
  )
}

/**
 * Renders the UI of every code block into the editor content.
 */
export function CodeBlockViews(): ReactNode {
  const identities = useEditorDerivedValue(getCodeBlockIdentities)
  const Component = useEditorDerivedValue(getCodeBlockViewComponent)
  if (!Component) return null
  return identities.map((identity) => {
    return createPortal(
      <CodeBlockContent identity={identity} Component={Component} />,
      identity.container,
      identity.key,
    )
  })
}
