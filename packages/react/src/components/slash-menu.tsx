import {
  buildFileMarkdown,
  type FilePasteOptions,
  type FileSaveErrorHandler,
  Command,
  Heading,
  Paragraph,
  GardSelection,
  ListItem,
  markdownToDoc,
  isSelectionInTableCell,
  dedentList,
  setTextblockType,
  setCodeBlock,
  toggleBlockquote,
  wrapInCircleTask,
  wrapInSquareTask,
  wrapInList,
} from '@meowdown/core/wordgard'
import { useState, useCallback, type ChangeEvent, type ReactElement } from 'react'

import { useEditor } from '../hooks/wordgard.ts'
import { formatNowTime, type TimeFormat } from '../utils/date-format.ts'

import type { SlashMenuSearchHandler } from './types.ts'
import {
  AutocompleteMenu,
  useAutocomplete,
  replaceText,
  type MenuRow,
} from './wordgard-autocomplete.tsx'

const defaultOnFileSaveError: FileSaveErrorHandler = (error) => {
  console.error('[meowdown] failed to save attached file:', error)
}

interface SlashMenuProps {
  singleParagraph?: boolean | undefined
  /**
   * The clock format the "Now" item inserts. Defaults to '12'.
   */
  timeFormat?: TimeFormat

  /**
   * Adds host items after the built-in ones. See `EditorProps.onSlashMenuSearch`.
   */
  onSlashMenuSearch?: SlashMenuSearchHandler

  /**
   * Persists files selected from the "Attach file" item. See `EditorProps.onFilePaste`.
   */
  onFilePaste?: FilePasteOptions['onFilePaste']

  /**
   * Called when an attached file fails to persist. See `EditorProps.onFileSaveError`.
   */
  onFileSaveError?: FilePasteOptions['onFileSaveError']
}

export function SlashMenu({
  singleParagraph,
  timeFormat = '12',
  onSlashMenuSearch,
  onFilePaste,
  onFileSaveError,
}: SlashMenuProps): ReactElement {
  const editor = useEditor()
  const [fileInput, setFileInput] = useState<HTMLInputElement | null>(null)
  const menu = useAutocomplete('slash', onSlashMenuSearch)
  const openFilePicker = useCallback(() => {
    fileInput?.click()
  }, [fileInput])

  const handleFileInputChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
      const input = event.currentTarget
      const files = Array.from(input.files ?? [])
      input.value = ''
      if (!onFilePaste || files.length === 0) return

      const onSaveError = onFileSaveError ?? defaultOnFileSaveError
      const markdown: string[] = []
      for (const file of files) {
        try {
          const destination = await onFilePaste(file)
          if (destination) markdown.push(buildFileMarkdown(file, destination))
        } catch (error) {
          onSaveError(error, file)
        }
      }

      if (markdown.length === 0 || editor.state.readOnly) return
      editor.focus()
      replaceText(
        editor,
        editor.state.selection.from,
        editor.state.selection.to,
        markdown.join('\n'),
      )
    },
    [editor, onFilePaste, onFileSaveError],
  )

  const rows: (MenuRow & { keywords?: string[] | undefined })[] = []
  if (menu.match && !singleParagraph && !isSelectionInTableCell(editor.state)) {
    rows.push({
      label: 'Text',
      keywords: ['paragraph', 'plain'],
      onSelect: () => {
        if (editor.state.sel.head.textblockParent?.parent?.type === ListItem)
          Command.dispatch(editor, dedentList)
        Command.dispatch(editor, setTextblockType, Paragraph)
      },
    })
    for (const level of [1, 2, 3, 4]) {
      rows.push({
        label: 'Heading ' + level,
        keywords: ['h' + level],
        kbd: '#'.repeat(level),
        onSelect: () => Command.dispatch(editor, setTextblockType, Heading.of(level)),
      })
    }
    rows.push(
      { label: 'Blockquote', kbd: '>', onSelect: () => Command.dispatch(editor, toggleBlockquote) },
      {
        label: 'Bullet list',
        kbd: '-',
        onSelect: () => Command.dispatch(editor, wrapInList, { kind: 'bullet' }),
      },
      {
        label: 'Ordered list',
        kbd: '1.',
        onSelect: () => Command.dispatch(editor, wrapInList, { kind: 'ordered' }),
      },
      {
        label: 'Task list',
        kbd: '+ [ ] ',
        onSelect: () => Command.dispatch(editor, wrapInCircleTask),
      },
      {
        label: 'Checkbox list',
        kbd: '- [ ] ',
        onSelect: () => Command.dispatch(editor, wrapInSquareTask),
      },
      {
        label: 'Code block',
        kbd: '```',
        onSelect: () => Command.dispatch(editor, setCodeBlock, ''),
      },
      {
        label: 'Math',
        kbd: '```math',
        keywords: ['latex'],
        onSelect: () => Command.dispatch(editor, setCodeBlock, 'math'),
      },
      {
        label: 'Table',
        onSelect: () => {
          const block = editor.state.sel.head.textblockParent
          if (!block) return
          const table = markdownToDoc('| | | |\n|---|---|---|\n| | | |\n| | | |')
          const from = block.node.content.length > 0 ? block.after : block.before
          editor.dispatch({
            changes: { from, to: block.after, insert: table.content },
            selection: GardSelection.cursor(from + 4),
            scrollIntoView: true,
          })
        },
      },
    )
  }
  rows.push({ label: 'Now', text: () => formatNowTime(timeFormat) })
  if (onFilePaste)
    rows.push({
      label: 'Attach file',
      keywords: ['attachment', 'file', 'upload'],
      onSelect: openFilePicker,
    })
  rows.push(...menu.items)
  const filtered = rows.filter((row) => {
    return [row.label, ...(row.keywords ?? [])]
      .join(' ')
      .toLowerCase()
      .includes(menu.match?.query ?? '')
  })
  return (
    <>
      {onFilePaste ? (
        <input
          ref={setFileInput}
          data-testid="slash-menu-file-input"
          type="file"
          multiple
          hidden
          onChange={handleFileInputChange}
        />
      ) : null}

      <AutocompleteMenu key={menu.match?.query} {...menu} rows={filtered} empty="No results" />
    </>
  )
}
