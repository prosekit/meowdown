import {
  buildFileMarkdown,
  isSelectionInTableCell,
  type FilePasteOptions,
  type FileSaveErrorHandler,
  type TypedEditor,
} from '@meowdown/core'
import { supportsRegexLookbehind } from '@ocavue/utils'
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactElement,
} from 'react'

import { useEditor, useEditorDerivedValue } from '../hooks/use-editor.tsx'
import { formatNowTime, type TimeFormat } from '../utils/date-format.ts'

import styles from './autocomplete-menu.module.css'
import {
  AutocompleteEmpty,
  AutocompleteItem,
  AutocompletePopup,
  useAutocompleteState,
} from './autocomplete-popup.tsx'
import { AutocompleteStore } from './autocomplete-store.ts'
import type { SlashMenuItem, SlashMenuSearchHandler } from './types.ts'

// Match inputs like "/", "/table", "/heading 1" etc. Do not match "/ heading"
// or "//", so double-slash text like "Name // Table" never runs a command.
const regex = new RegExp(
  (supportsRegexLookbehind() ? String.raw`(?<!\S)` : '') + String.raw`\/(?!\/)(\S.*)?$`,
  'u',
)

function createStore(): AutocompleteStore {
  return new AutocompleteStore({ regex })
}

const defaultOnFileSaveError: FileSaveErrorHandler = (error) => {
  console.error('[meowdown] failed to save attached file:', error)
}

interface SlashMenuItemProps {
  label: string
  keywords?: string[]
  detail?: string
  kbd?: string
  onSelect: VoidFunction
}

function SlashMenuItem({ label, keywords, detail, kbd, onSelect }: SlashMenuItemProps) {
  return (
    <AutocompleteItem value={[label, ...(keywords ?? [])].join(' ')} onSelect={onSelect}>
      <span className={detail ? styles.Label : undefined}>{label}</span>
      {detail ? <span className={styles.Detail}>{detail}</span> : null}
      {kbd && <kbd>{kbd}</kbd>}
    </AutocompleteItem>
  )
}

interface SlashMenuProps {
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

// Hoisted so its identity is stable across renders, as useEditorDerivedValue
// requires.
function selectionInTableCell(editor: TypedEditor): boolean {
  return isSelectionInTableCell(editor.state)
}

interface BuiltinSlashMenuItemsProps {
  editor: TypedEditor
  timeFormat: TimeFormat
  /**
   * Opens the file picker. The "Attach file" item is hidden when undefined.
   */
  onAttachFile: VoidFunction | undefined
}

function BuiltinSlashMenuItems({
  editor,
  timeFormat,
  onAttachFile,
}: BuiltinSlashMenuItemsProps): ReactElement {
  // A table cell holds inline content only, so the block-creating items below
  // are no-ops there. Hide them and offer only inline items.
  const inTableCell = useEditorDerivedValue(selectionInTableCell)

  return (
    <>
      {!inTableCell && (
        <>
          <SlashMenuItem
            label="Text"
            keywords={['paragraph', 'plain']}
            onSelect={() => editor.commands.turnIntoText()}
          />
          <SlashMenuItem
            label="Heading 1"
            keywords={['h1']}
            kbd="#"
            onSelect={() => editor.commands.setHeading({ level: 1 })}
          />
          <SlashMenuItem
            label="Heading 2"
            keywords={['h2']}
            kbd="##"
            onSelect={() => editor.commands.setHeading({ level: 2 })}
          />
          <SlashMenuItem
            label="Heading 3"
            keywords={['h3']}
            kbd="###"
            onSelect={() => editor.commands.setHeading({ level: 3 })}
          />
          <SlashMenuItem
            label="Heading 4"
            keywords={['h4']}
            kbd="####"
            onSelect={() => editor.commands.setHeading({ level: 4 })}
          />
          <SlashMenuItem
            label="Blockquote"
            kbd=">"
            onSelect={() => editor.commands.setBlockquote()}
          />
          <SlashMenuItem
            label="Bullet list"
            kbd="-"
            onSelect={() => editor.commands.wrapInList({ kind: 'bullet' })}
          />
          <SlashMenuItem
            label="Ordered list"
            kbd="1."
            onSelect={() => editor.commands.wrapInList({ kind: 'ordered' })}
          />
          {/* The user-facing copy ("Task list" / "Checkbox list") intentionally
              differs from the internal command names (`wrapInCircleTask` /
              `wrapInSquareTask`, "circle / square checkbox task"). */}
          <SlashMenuItem
            label="Task list"
            kbd="+ [ ] "
            onSelect={() => editor.commands.wrapInCircleTask()}
          />
          <SlashMenuItem
            label="Checkbox list"
            kbd="- [ ] "
            onSelect={() => editor.commands.wrapInSquareTask()}
          />
          <SlashMenuItem
            label="Code block"
            kbd="```"
            onSelect={() => editor.commands.setCodeBlock()}
          />
          <SlashMenuItem
            label="Math"
            keywords={['latex']}
            kbd="```math"
            onSelect={() => editor.commands.insertMarkdown('```math\n```')}
          />
          <SlashMenuItem
            label="Table"
            onSelect={() => editor.commands.insertTable({ row: 3, col: 3, header: true })}
          />
        </>
      )}
      <SlashMenuItem
        label="Now"
        onSelect={() => editor.commands.insertText({ text: formatNowTime(timeFormat) })}
      />
      {onAttachFile ? (
        <SlashMenuItem
          label="Attach file"
          keywords={['attachment', 'file', 'upload']}
          onSelect={onAttachFile}
        />
      ) : null}
    </>
  )
}

const BuiltinSlashMenuItemsMemo = /* @__PURE__ */ memo(BuiltinSlashMenuItems)

export function SlashMenu({
  timeFormat = '12',
  onSlashMenuSearch,
  onFilePaste,
  onFileSaveError,
}: SlashMenuProps): ReactElement {
  const editor = useEditor()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [store] = useState(createStore)
  const { open, query } = useAutocompleteState(store)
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
    // Defer so the effect body doesn't call setState synchronously.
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
      editor.commands.insertText({ text: markdown.join('\n') })
    },
    [editor, onFilePaste, onFileSaveError],
  )

  return (
    <>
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
      <AutocompletePopup store={store} testId="slash-menu">
        <BuiltinSlashMenuItemsMemo
          editor={editor}
          timeFormat={timeFormat}
          onAttachFile={onFilePaste ? openFilePicker : undefined}
        />
        {hostItems.map((item) => (
          <SlashMenuItem
            key={item.id ?? item.label}
            label={item.label}
            keywords={item.keywords}
            detail={item.detail}
            onSelect={item.onSelect}
          />
        ))}
        <AutocompleteEmpty>No results</AutocompleteEmpty>
      </AutocompletePopup>
    </>
  )
}
