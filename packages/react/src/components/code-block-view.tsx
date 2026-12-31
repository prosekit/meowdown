import { Combobox } from '@base-ui/react/combobox'
import { Menu } from '@base-ui/react/menu'
import {
  codeBlockLanguages,
  defineCodeBlockViews,
  deleteCodeBlock as removeCodeBlock,
  GardSelection,
  type Wordgard,
  type CodeBlockSlot,
  type CodeBlockViewProps,
  type LanguageItem,
} from '@meowdown/core/wordgard'
import { clsx } from 'clsx/lite'
import {
  memo,
  use,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useReducer,
  useState,
  useLayoutEffect,
  useRef,
  type ComponentType,
  type MouseEvent,
  type ReactElement,
} from 'react'
import { createPortal } from 'react-dom'

import {
  ICON_BUTTON_CLASS,
  MENU_ITEM_CLASS,
  MENU_ITEM_INDICATOR_CLASS,
  MENU_POPUP_CLASS,
  MENU_POSITIONER_CLASS,
} from '../class-names.ts'
import { useKaTeX } from '../hooks/use-katex.ts'
import { usePele } from '../hooks/use-pele.ts'
import { useExtension } from '../hooks/wordgard.ts'
import { writeClipboardText } from '../utils/write-clipboard-text.ts'

import { ActionMenuItem, ActionMenuPopup } from './action-menu.tsx'
import {
  CODE_BLOCK_TOOLBAR_IDLE,
  getCodeBlockToolbarFinalFocus,
  isCodeBlockToolbarActive,
  reduceCodeBlockToolbar,
} from './code-block-toolbar-state.ts'
import styles from './code-block-view.module.css'
import { CollisionBoundaryContext } from './collision-boundary.ts'
import { CopyButton } from './copy-button.tsx'
import { Icon } from './icon.tsx'
import { MathRender } from './math-render.tsx'
import { MermaidRender } from './mermaid-render.tsx'

export type { CodeBlockViewProps } from '@meowdown/core/wordgard'

const isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

export function CodeBlockViews({
  component: Component = CodeBlockView,
}: {
  component?: ComponentType<CodeBlockViewProps> | false | undefined
}) {
  const [slots, setSlots] = useState<CodeBlockSlot[]>([])
  const enabled = Component !== false
  const extension = useMemo(
    () => (enabled ? defineCodeBlockViews(styles.Root, setSlots) : null),
    [enabled],
  )
  useExtension(extension)
  if (!Component) return null
  return slots.map((slot) => createPortal(<Component {...slot} />, slot.host, slot.id))
}

export function CodeBlockView(props: CodeBlockViewProps): ReactElement {
  const { node, view, getPos, selected, language, caretInside, setLanguage, openMenu } = props
  const isMath = language === 'math'
  const isMermaid = language === 'mermaid'
  const code = node.textContent()

  const katex = useKaTeX(isMath)
  const mermaid = usePele(isMermaid)
  const showMathPreview = isMath && katex != null
  const showMermaidPreview = isMermaid && mermaid != null
  const showPreview = showMathPreview || showMermaidPreview
  const previewCode = useDeferredValue(showPreview ? code : '')

  // The preview replaces the source only when the caret is elsewhere; with the
  // caret inside, the source stays on top and the preview updates live below.
  // An empty or not-yet-rendered block keeps its source, so it never turns
  // invisible and unclickable.
  const previewOnly = showPreview && !caretInside && code.trim() !== ''

  const focusRequestedRef = useRef(false)
  useLayoutEffect(() => {
    if (caretInside && focusRequestedRef.current) {
      focusRequestedRef.current = false
      view.focus()
    }
  }, [caretInside, view])

  const focusSource = useCallback(
    (event: MouseEvent) => {
      event.preventDefault()
      const pos = getPos()
      if (pos == null) return
      focusRequestedRef.current = !caretInside
      view.dispatch({ selection: GardSelection.cursor(pos + 1) })
      view.flush()
      if (caretInside) view.focus()
    },
    [view, getPos, caretInside],
  )

  return (
    <div data-preview={previewOnly || undefined} data-selected={selected || undefined}>
      {
        /* Skip rendering the toolbar during dragging to improve the performance of rendering the drag preview image in Safari */
        selected ? null : (
          <CodeBlockToolbar
            code={code}
            language={language}
            setLanguage={setLanguage}
            view={view}
            getPos={getPos}
            openMenu={openMenu}
          />
        )
      }
      {showMathPreview && (
        <MathRender
          katex={katex}
          formula={previewCode}
          displayMode
          className={styles.Preview}
          data-testid="code-block-math-preview"
          data-scroll-x
          onMouseDown={focusSource}
        />
      )}
      {showMermaidPreview && (
        <MermaidRender
          renderer={mermaid}
          source={previewCode}
          className={clsx(styles.Preview, styles.MermaidPreview)}
          data-testid="code-block-mermaid-preview"
          data-scroll-x
          onMouseDown={focusSource}
        />
      )}
    </div>
  )
}

interface CodeBlockToolbarProps {
  code: string
  language: string
  setLanguage: (language: string) => void
  view: Wordgard
  getPos: () => number | undefined
  openMenu: CodeBlockViewProps['openMenu']
}

function CodeBlockToolbar({
  code,
  language,
  setLanguage,
  view,
  getPos,
  openMenu,
}: CodeBlockToolbarProps) {
  const [state, dispatch] = useReducer(reduceCodeBlockToolbar, CODE_BLOCK_TOOLBAR_IDLE)

  const changeMenuOpen = useCallback((open: boolean) => {
    dispatch(
      open
        ? { type: 'open', popup: 'menu', focusReturn: 'trigger' }
        : { type: 'close', popup: 'menu' },
    )
  }, [])

  const completeMenuOpenChange = useCallback((open: boolean) => {
    if (!open) dispatch({ type: 'closed', popup: 'menu' })
  }, [])

  const changeLanguageOpen = useCallback((open: boolean) => {
    dispatch(
      open
        ? { type: 'open', popup: 'language', focusReturn: 'trigger' }
        : { type: 'close', popup: 'language' },
    )
  }, [])

  const completeLanguageOpenChange = useCallback((open: boolean) => {
    if (!open) dispatch({ type: 'closed', popup: 'language' })
  }, [])

  useEffect(() => {
    return openMenu(() => {
      dispatch({ type: 'open', popup: 'menu', focusReturn: 'editor' })
    })
  }, [openMenu])

  const finalFocus = getCodeBlockToolbarFinalFocus(state)
  const getFinalFocus = useCallback((): boolean => {
    if (finalFocus !== 'editor') return finalFocus === 'trigger'
    view.focus()
    return false
  }, [finalFocus, view])

  const handOverToLanguagePicker = useCallback(() => {
    dispatch({ type: 'handOver' })
  }, [])

  const copyCode = useCallback(() => {
    void writeClipboardText(code)
  }, [code])

  const deleteCodeBlock = useCallback(() => {
    const pos = getPos()
    if (pos == null) return
    removeCodeBlock(view, pos)
    requestAnimationFrame(() => {
      if (view.dom.isConnected) view.focus()
    })
  }, [getPos, view])

  // Read when the menu opens: a read-only switch does not re-render the view.
  const canDeleteCodeBlock = useCallback(() => !view.state.readOnly, [view])

  return (
    <div
      className={styles.Toolbar}
      contentEditable={false}
      data-open={isCodeBlockToolbarActive(state) || undefined}
    >
      <CodeBlockLanguagePickerMemo
        language={language}
        setLanguage={setLanguage}
        open={state.open === 'language'}
        onOpenChange={changeLanguageOpen}
        onOpenChangeComplete={completeLanguageOpenChange}
        getFinalFocus={getFinalFocus}
      />
      <CopyButton
        getText={() => code}
        label="Copy code"
        className={ICON_BUTTON_CLASS}
        data-testid="code-block-copy"
      />
      <CodeBlockMenu
        open={state.open === 'menu'}
        onOpenChange={changeMenuOpen}
        onOpenChangeComplete={completeMenuOpenChange}
        getFinalFocus={getFinalFocus}
        onChangeLanguage={handOverToLanguagePicker}
        onCopyCode={copyCode}
        onDelete={deleteCodeBlock}
        canDelete={canDeleteCodeBlock}
      />
    </div>
  )
}

interface CodeBlockMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenChangeComplete: (open: boolean) => void
  getFinalFocus: () => boolean
  onChangeLanguage: VoidFunction
  onCopyCode: VoidFunction
  onDelete: VoidFunction
  /**
   * Whether to offer `onDelete`, read each time the menu opens.
   */
  canDelete: () => boolean
}

function CodeBlockMenu({
  open,
  onOpenChange,
  onOpenChangeComplete,
  getFinalFocus,
  onChangeLanguage,
  onCopyCode,
  onDelete,
  canDelete,
}: CodeBlockMenuProps): ReactElement {
  return (
    <Menu.Root open={open} onOpenChange={onOpenChange} onOpenChangeComplete={onOpenChangeComplete}>
      <Menu.Trigger
        className={ICON_BUTTON_CLASS}
        aria-label="More"
        title={`More (${isApple ? '⌘/' : 'Ctrl+/'})`}
        data-testid="code-block-menu"
      >
        <Icon name="ellipsis" />
      </Menu.Trigger>
      <CodeBlockMenuPopup
        getFinalFocus={getFinalFocus}
        onChangeLanguage={onChangeLanguage}
        onCopyCode={onCopyCode}
        onDelete={onDelete}
        canDelete={canDelete}
      />
    </Menu.Root>
  )
}

interface CodeBlockMenuPopupProps {
  getFinalFocus: () => boolean
  onChangeLanguage: VoidFunction
  onCopyCode: VoidFunction
  onDelete: VoidFunction
  canDelete: () => boolean
}

function CodeBlockMenuPopup({
  getFinalFocus,
  onChangeLanguage,
  onCopyCode,
  onDelete,
  canDelete,
}: CodeBlockMenuPopupProps): ReactElement {
  return (
    <ActionMenuPopup finalFocus={getFinalFocus} testId="code-block-menu-popup">
      <ActionMenuItem
        icon="braces"
        label="Change language"
        onClick={onChangeLanguage}
        testId="code-block-menu-language"
      />
      <ActionMenuItem
        icon="copy"
        label="Copy code"
        onClick={onCopyCode}
        testId="code-block-menu-copy"
      />
      {canDelete() && (
        <ActionMenuItem
          icon="trash-2"
          label="Delete"
          onClick={onDelete}
          testId="code-block-menu-delete"
        />
      )}
    </ActionMenuPopup>
  )
}

interface CodeBlockLanguagePickerProps {
  language: string
  setLanguage: (language: string) => void
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenChangeComplete: (open: boolean) => void
  getFinalFocus: () => boolean
}

function CodeBlockLanguagePicker({
  language,
  setLanguage,
  open,
  onOpenChange,
  onOpenChangeComplete,
  getFinalFocus,
}: CodeBlockLanguagePickerProps): ReactElement {
  const collisionBoundary = use(CollisionBoundaryContext)
  // Fall back to the raw value so an alias or unknown language still shows in
  // the trigger instead of looking empty.
  const selected = useMemo<LanguageItem>(() => {
    return (
      codeBlockLanguages.find((item) => item.value === language) ?? {
        value: language,
        label: language,
      }
    )
  }, [language])

  const [query, setQuery] = useState('')

  // Offer the typed value as an option when it doesn't match a known one.
  const itemsForView = useMemo<readonly LanguageItem[]>(() => {
    const value = query.trim()
    if (!value) return codeBlockLanguages
    const lowercased = value.toLowerCase()
    const known = codeBlockLanguages.some(
      (item) => item.value.toLowerCase() === lowercased || item.label.toLowerCase() === lowercased,
    )
    return known ? codeBlockLanguages : [...codeBlockLanguages, { value, label: `Use "${value}"` }]
  }, [query])

  return (
    <Combobox.Root
      items={itemsForView}
      autoHighlight
      value={selected}
      onValueChange={(item) => setLanguage(item?.value ?? '')}
      inputValue={query}
      onInputValueChange={setQuery}
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(open) => {
        onOpenChangeComplete(open)
        if (!open) setQuery('')
      }}
    >
      <Combobox.Trigger className={styles.Trigger} data-testid="code-block-language">
        <Combobox.Value placeholder="Plain Text" />
        <Combobox.Icon className={styles.TriggerIcon}>
          <Icon name="chevrons-up-down" />
        </Combobox.Icon>
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner
          className={MENU_POSITIONER_CLASS}
          sideOffset={4}
          collisionBoundary={collisionBoundary}
        >
          <Combobox.Popup
            className={clsx(MENU_POPUP_CLASS, styles.Popup)}
            finalFocus={getFinalFocus}
          >
            <div className={styles.SearchRow}>
              <Combobox.Input
                className={styles.Search}
                placeholder="Search or type a language"
                data-testid="code-block-language-search"
              />
            </div>
            <Combobox.Empty className={styles.Empty}>No languages found.</Combobox.Empty>
            <Combobox.List className={styles.List}>
              {(item: LanguageItem) => (
                <Combobox.Item
                  key={item.label}
                  value={item}
                  className={clsx(MENU_ITEM_CLASS, styles.Item)}
                >
                  <Combobox.ItemIndicator
                    className={clsx(MENU_ITEM_INDICATOR_CLASS, styles.ItemIndicator)}
                  >
                    <Icon name="check" />
                  </Combobox.ItemIndicator>
                  <span className={styles.ItemText}>{item.label}</span>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}

const CodeBlockLanguagePickerMemo = /* @__PURE__ */ memo(CodeBlockLanguagePicker)
