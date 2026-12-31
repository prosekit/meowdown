import {
  buildFileMarkdown,
  insertMarkdown,
  insertTable,
  isSelectionInTableCell,
  setCodeBlock,
  setHeading,
  textToInlineLeaves,
  turnIntoText,
  wrapInBlockquote,
  wrapInCircleTask,
  wrapInList,
  wrapInSquareTask,
  type FilePasteOptions,
  type FileSaveErrorHandler,
  type TypedEditor,
} from '@meowdown/core'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactElement,
} from 'react'
import { GardSelection } from 'wordgard/state'

import { runCommand, useEditor, useEditorDerivedValue } from '../context/editor-context.tsx'
import { formatNowTime, type TimeFormat } from '../utils/date-format.ts'

import { AutocompletePopup, type AutocompletePopupItem } from './autocomplete-popup.tsx'
import type { SlashMenuItem, SlashMenuSearchHandler } from './types.ts'

// Match inputs like "/", "/table", "/heading 1" etc. Do not match "/ heading"
// or "//", so double-slash text like "Name // Table" never runs a command.
const regex = /(?<!\S)\/(?!\/)(\S.*)?$/u

const defaultOnFileSaveError: FileSaveErrorHandler = (error) => {
  console.error('[meowdown] failed to save attached file:', error)
}

function insertPlainText(editor: TypedEditor, text: string): void {
  const { from, to } = editor.state.selection
  editor.dispatch({
    changes: { from, to, insert: textToInlineLeaves(text) },
    selection: GardSelection.cursor(from + text.length),
    scrollIntoView: true,
    userEvent: 'input',
  })
}

interface SlashMenuProps {
  timeFormat?: TimeFormat
  onSlashMenuSearch?: SlashMenuSearchHandler
  onFilePaste?: FilePasteOptions['onFilePaste']
  onFileSaveError?: FilePasteOptions['onFileSaveError']
}

function selectionInTableCell(editor: TypedEditor): boolean {
  return isSelectionInTableCell(editor.state)
}

export function SlashMenu({
  timeFormat = '12',
  onSlashMenuSearch,
  onFilePaste,
  onFileSaveError,
}: SlashMenuProps): ReactElement {
  const editor = useEditor()
  const inTableCell = useEditorDerivedValue(selectionInTableCell)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [hostItems, setHostItems] = useState<SlashMenuItem[]>([])

  const fetchHostItems = useCallback(
    async (query: string, signal: AbortSignal): Promise<void> => {
      if (!onSlashMenuSearch || signal.aborted) return
      const result = await onSlashMenuSearch(query)
      if (signal.aborted) return
      setHostItems(result)
    },
    [onSlashMenuSearch],
  )

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    queueMicrotask(() => {
      void fetchHostItems(query, controller.signal)
    })
    return () => {
      controller.abort()
    }
  }, [open, query, fetchHostItems])

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click()
  }, [])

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

      if (markdown.length === 0) return
      editor.focus()
      insertPlainText(editor, markdown.join('\n'))
    },
    [editor, onFilePaste, onFileSaveError],
  )

  const items = useMemo<AutocompletePopupItem[]>(() => {
    const list: AutocompletePopupItem[] = []
    if (!inTableCell) {
      list.push(
        {
          key: 'text',
          value: 'Text paragraph plain',
          label: 'Text',
          onSelect: () => runCommand(editor, turnIntoText()),
        },
        {
          key: 'h1',
          value: 'Heading 1 h1',
          label: 'Heading 1',
          kbd: '#',
          onSelect: () => runCommand(editor, setHeading(1)),
        },
        {
          key: 'h2',
          value: 'Heading 2 h2',
          label: 'Heading 2',
          kbd: '##',
          onSelect: () => runCommand(editor, setHeading(2)),
        },
        {
          key: 'h3',
          value: 'Heading 3 h3',
          label: 'Heading 3',
          kbd: '###',
          onSelect: () => runCommand(editor, setHeading(3)),
        },
        {
          key: 'h4',
          value: 'Heading 4 h4',
          label: 'Heading 4',
          kbd: '####',
          onSelect: () => runCommand(editor, setHeading(4)),
        },
        {
          key: 'blockquote',
          value: 'Blockquote',
          label: 'Blockquote',
          kbd: '>',
          onSelect: () => runCommand(editor, wrapInBlockquote),
        },
        {
          key: 'bullet',
          value: 'Bullet list',
          label: 'Bullet list',
          kbd: '-',
          onSelect: () => runCommand(editor, wrapInList({ kind: 'bullet' })),
        },
        {
          key: 'ordered',
          value: 'Ordered list',
          label: 'Ordered list',
          kbd: '1.',
          onSelect: () => runCommand(editor, wrapInList({ kind: 'ordered' })),
        },
        {
          key: 'task',
          value: 'Task list',
          label: 'Task list',
          kbd: '+ [ ] ',
          onSelect: () => runCommand(editor, wrapInCircleTask()),
        },
        {
          key: 'checkbox',
          value: 'Checkbox list',
          label: 'Checkbox list',
          kbd: '- [ ] ',
          onSelect: () => runCommand(editor, wrapInSquareTask()),
        },
        {
          key: 'code',
          value: 'Code block',
          label: 'Code block',
          kbd: '```',
          onSelect: () => runCommand(editor, setCodeBlock()),
        },
        {
          key: 'math',
          value: 'Math latex',
          label: 'Math',
          kbd: '```math',
          onSelect: () => runCommand(editor, insertMarkdown('```math\n```')),
        },
        {
          key: 'table',
          value: 'Table',
          label: 'Table',
          onSelect: () => runCommand(editor, insertTable({ row: 3, column: 3, header: true })),
        },
      )
    }
    list.push({
      key: 'now',
      value: 'Now',
      label: 'Now',
      onSelect: () => insertPlainText(editor, formatNowTime(timeFormat)),
    })
    const attachItem: AutocompletePopupItem[] = onFilePaste
      ? [
          {
            key: 'attach-file',
            value: 'Attach file attachment file upload',
            label: 'Attach file',
            onSelect: openFilePicker,
          },
        ]
      : []
    const extraItems: AutocompletePopupItem[] = hostItems.map((item) => ({
      key: `host-${item.id ?? item.label}`,
      value: [item.label, ...(item.keywords ?? [])].join(' '),
      label: item.label,
      detail: item.detail,
      onSelect: item.onSelect,
    }))
    return [...list, ...attachItem, ...extraItems]
  }, [editor, inTableCell, timeFormat, onFilePaste, openFilePicker, hostItems])

  return (
    <AutocompletePopup
      regex={regex}
      testId="slash-menu"
      items={items}
      emptyText="No results"
      filter
      onOpenChange={setOpen}
      onQueryChange={setQuery}
    >
      {onFilePaste ? (
        <input
          ref={fileInputRef}
          data-testid="slash-menu-file-input"
          type="file"
          multiple
          hidden
          onChange={handleFileInputChange}
        />
      ) : null}
    </AutocompletePopup>
  )
}
