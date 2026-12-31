import { Popover } from '@base-ui/react/popover'
import {
  defineLinkEditKeymap,
  defineLinkHoverHandler,
  dismissLinkHover,
  getLinkText,
  getVirtualElementFromRange,
  insertLink,
  isLinkTextForHref,
  isModEvent,
  normalizeHref,
  removeLink as removeLinkCommand,
  selectText,
  updateLink,
  type LinkClickHandler,
  type LinkCopyHandler,
  type LinkEditOptions,
  type LinkPreview,
  type LinkPreviewResolver,
  type LinkUnit,
  type TypedEditor,
  type VirtualElement,
} from '@meowdown/core'
import {
  use,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { runCommand, useEditor, useExtension } from '../context/editor-context.tsx'

import { CollisionBoundaryContext } from './collision-boundary.ts'
import { CopyButton } from './copy-button.tsx'
import { Icon } from './icon.tsx'
import { getLinkMenuView, LINK_MENU_IDLE, reduceLinkMenu } from './link-menu-state.ts'
import styles from './link-menu.module.css'

export interface LinkMenuProps {
  onLinkClick?: LinkClickHandler
  onLinkCopy?: LinkCopyHandler
  resolveLinkPreview?: LinkPreviewResolver
  readOnly?: boolean
}

type PreviewResult =
  | { readonly status: 'failed' }
  | { readonly status: 'resolved'; readonly preview: LinkPreview }

type PreviewState = { readonly status: 'idle' | 'loading' } | PreviewResult

function useLinkPreview(
  href: string | undefined,
  resolveLinkPreview: LinkPreviewResolver | undefined,
): PreviewState {
  const [settled, setSettled] = useState<{
    readonly href: string
    readonly result: PreviewResult
  }>()

  useEffect(() => {
    if (!href || !resolveLinkPreview || !isWebHref(href)) return

    let stale = false
    void Promise.resolve()
      .then(() => resolveLinkPreview(href))
      .then((preview) => {
        if (!stale) {
          setSettled({
            href,
            result: preview ? { status: 'resolved', preview } : { status: 'failed' },
          })
        }
      })
      .catch(() => {
        if (!stale) setSettled({ href, result: { status: 'failed' } })
      })

    return () => {
      stale = true
    }
  }, [href, resolveLinkPreview])

  if (!href || !resolveLinkPreview || !isWebHref(href)) return { status: 'idle' }
  return settled?.href === href ? settled.result : { status: 'loading' }
}

function isWebHref(href: string): boolean {
  try {
    const protocol = new URL(href).protocol
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

function selectLinkUnit(editor: TypedEditor, link: LinkUnit): void {
  runCommand(editor, selectText(link.unit.from, link.unit.to))
  editor.focus()
}

function LinkPopover({
  anchor,
  open,
  onClose,
  onCloseComplete,
  onPopupHover,
  children,
}: {
  anchor?: VirtualElement
  open: boolean
  onClose: () => void
  onCloseComplete?: () => void
  onPopupHover?: (over: boolean) => void
  children: ReactNode
}) {
  const collisionBoundary = use(CollisionBoundaryContext)
  return (
    <Popover.Root
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      onOpenChangeComplete={(open) => {
        if (!open) onCloseComplete?.()
      }}
    >
      <Popover.Portal>
        <Popover.Positioner
          anchor={anchor}
          side="bottom"
          sideOffset={8}
          collisionBoundary={collisionBoundary}
          className={styles.Positioner}
        >
          <Popover.Popup
            className={styles.Popup}
            data-testid="link-popover"
            initialFocus={false}
            finalFocus={false}
            onMouseEnter={() => onPopupHover?.(true)}
            onMouseLeave={() => onPopupHover?.(false)}
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function LinkAnchor({
  href,
  className,
  onLinkClick,
  children,
}: {
  href: string
  className: string
  onLinkClick?: LinkClickHandler
  children: ReactNode
}) {
  return (
    <a
      className={className}
      href={href}
      title={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        if (!onLinkClick) return
        event.preventDefault()
        onLinkClick({ href, event: event.nativeEvent, mod: isModEvent(event) })
      }}
    >
      {children}
    </a>
  )
}

function LinkActions({
  href,
  onLinkCopy,
  onEdit,
  onRemove,
}: {
  href: string
  onLinkCopy?: LinkCopyHandler
  onEdit?: () => void
  onRemove?: () => void
}) {
  return (
    <div className={styles.Actions}>
      <CopyButton
        getText={() => href}
        label="Copy link"
        className={styles.Button}
        onCopy={() => onLinkCopy?.({ href })}
      />
      {onEdit && (
        <button
          type="button"
          className={styles.Button}
          title="Edit link"
          aria-label="Edit link"
          onClick={onEdit}
        >
          <Icon name="pencil" />
        </button>
      )}
      {onRemove && (
        <button
          type="button"
          className={styles.Button}
          title="Remove link"
          aria-label="Remove link"
          onClick={onRemove}
        >
          <Icon name="unlink" />
        </button>
      )}
    </div>
  )
}

function PreviewIcon({ preview }: { preview: LinkPreview }) {
  const [failed, setFailed] = useState(false)
  if (!preview.iconSrc || failed) return <Icon name="earth" />
  return <img src={preview.iconSrc} alt="" onError={() => setFailed(true)} />
}

function getHostname(href: string): string {
  try {
    return new URL(href).hostname
  } catch {
    return href
  }
}

function LinkInfoContent({
  href,
  previewState,
  onLinkClick,
  onLinkCopy,
  onEdit,
  onRemove,
  onUseTitle,
}: {
  href: string
  previewState: PreviewState
  onLinkClick?: LinkClickHandler
  onLinkCopy?: LinkCopyHandler
  onEdit?: () => void
  onRemove?: () => void
  onUseTitle?: (title: string) => void
}) {
  if (previewState.status === 'resolved') {
    const { preview } = previewState
    return (
      <div data-testid="link-popover-info">
        <div className={styles.Preview}>
          <div className={styles.Icon}>
            <PreviewIcon key={preview.iconSrc} preview={preview} />
          </div>
          <div className={styles.PreviewBody}>
            <LinkAnchor href={href} className={styles.Title} onLinkClick={onLinkClick}>
              {preview.title}
            </LinkAnchor>
            <div className={styles.Host}>{getHostname(href)}</div>
          </div>
          <LinkActions href={href} onLinkCopy={onLinkCopy} onEdit={onEdit} onRemove={onRemove} />
        </div>
        {preview.description && (
          <div className={styles.DescriptionWrap}>
            <p className={styles.Description} data-testid="link-popover-description">
              {preview.description}
            </p>
          </div>
        )}
        {onUseTitle && (
          <div className={styles.ReplaceRow}>
            <Icon name="sparkles" />
            <span>Replace URL with its title?</span>
            <button
              type="button"
              className={styles.ReplaceButton}
              aria-label="Replace URL with its title"
              onClick={() => onUseTitle(preview.title)}
            >
              Yes
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div data-testid="link-popover-info">
      <div className={styles.Row}>
        <LinkAnchor href={href} className={styles.Url} onLinkClick={onLinkClick}>
          {href}
        </LinkAnchor>
        <LinkActions href={href} onLinkCopy={onLinkCopy} onEdit={onEdit} onRemove={onRemove} />
      </div>
      {previewState.status === 'loading' && (
        <div
          className={styles.Skeleton}
          data-testid="link-popover-loading"
          role="status"
          aria-label="Loading link preview"
        >
          <div className={styles.SkeletonLine} />
          <div className={styles.SkeletonLineShort} />
        </div>
      )}
    </div>
  )
}

function LinkEditContent({
  edit,
  resolveLinkPreview,
  onSubmit,
  onRemove,
}: {
  edit: LinkEditOptions
  resolveLinkPreview?: LinkPreviewResolver
  onSubmit: (text: string, href: string) => void
  onRemove?: () => void
}) {
  const [text, setText] = useState(edit.text)
  const [href, setHref] = useState(edit.link?.href ?? '')
  const [debouncedHref, setDebouncedHref] = useState(href.trim())
  const hrefInputRef = useRef<HTMLInputElement>(null)
  // Preview the URL saving would produce, so a bare `example.com` resolves.
  const previewHref = normalizeHref(debouncedHref)
  const previewState = useLinkPreview(previewHref || undefined, resolveLinkPreview)
  // The debounce must settle first: until then `previewState` still belongs
  // to the previous URL, and "Use page title" would apply the old page's
  // title.
  const canUseTitle =
    !!edit.link && debouncedHref === href.trim() && isLinkTextForHref(text, previewHref)
  const canSave = text.trim() !== '' && href.trim() !== ''

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedHref(href.trim()), 400)
    return () => window.clearTimeout(timer)
  }, [href])

  useEffect(() => {
    hrefInputRef.current?.focus()
    hrefInputRef.current?.select()
  }, [])

  return (
    <form
      className={styles.Form}
      data-testid="link-popover-edit"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave) onSubmit(text, href)
      }}
    >
      <label className={styles.Field}>
        <span>Text</span>
        <input
          className={styles.Input}
          value={text}
          data-testid="link-popover-text-input"
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <label className={styles.Field}>
        <span>Link</span>
        <input
          ref={hrefInputRef}
          className={styles.Input}
          value={href}
          placeholder="Paste link…"
          data-testid="link-popover-input"
          onChange={(event) => setHref(event.target.value)}
        />
      </label>
      <div className={styles.FormActions}>
        {onRemove && (
          <button type="button" className={styles.RemoveButton} onClick={onRemove}>
            Remove link
          </button>
        )}
        {canUseTitle && previewState.status === 'resolved' && (
          <button
            type="button"
            className={styles.UseTitleButton}
            onClick={() => setText(previewState.preview.title)}
          >
            Use page title
          </button>
        )}
        <button
          type="submit"
          className={styles.SaveButton}
          disabled={!canSave}
          data-testid="link-popover-submit"
        >
          Save
        </button>
      </div>
    </form>
  )
}

export function LinkMenu({
  onLinkClick,
  onLinkCopy,
  resolveLinkPreview,
  readOnly = false,
}: LinkMenuProps): ReactNode {
  const editor: TypedEditor = useEditor()
  const [state, dispatch] = useReducer(reduceLinkMenu, LINK_MENU_IDLE)
  const isPointerOverPopupRef = useRef(false)

  const linkHoverExtension = useMemo(() => {
    const canLeave = (): boolean => !isPointerOverPopupRef.current
    return defineLinkHoverHandler(
      (hit) => {
        // A popup that closes under a still pointer fires no `mouseleave`.
        if (!hit) isPointerOverPopupRef.current = false
        dispatch({ type: 'hover', link: hit?.payload })
      },
      { canLeave },
    )
  }, [])
  useExtension(linkHoverExtension)

  const linkEditExtension = useMemo(
    () => (readOnly ? null : defineLinkEditKeymap((edit) => dispatch({ type: 'edit', edit }))),
    [readOnly],
  )
  useExtension(linkEditExtension)

  const handlePointerHover = useCallback((over: boolean) => {
    isPointerOverPopupRef.current = over
  }, [])

  const close = useCallback(() => {
    isPointerOverPopupRef.current = false
    dismissLinkHover(editor.state)
    dispatch({ type: 'close' })
  }, [editor])

  const view = getLinkMenuView(state)
  const edit = view?.kind === 'edit' ? view.edit : undefined
  const link = view?.kind === 'preview' ? view.link : undefined

  const handleEditRemove = useCallback(() => {
    runCommand(editor, removeLinkCommand())
    close()
  }, [editor, close])

  const handleEditSubmit = useCallback(
    (text: string, href: string) => {
      if (!edit) return
      if (edit.link) {
        // An unchanged label passes no `text`: passing it rebuilds the
        // whole unit and strips authored Markdown like `[**Docs**](...)`.
        runCommand(
          editor,
          updateLink({
            text: text === edit.text ? undefined : text,
            href,
            title: edit.link.title,
          }),
        )
      } else {
        runCommand(editor, insertLink({ text, href }))
      }
      close()
    },
    [edit, editor, close],
  )

  const mutable = link != null && !readOnly && link.form !== 'reference'

  const linkText = useMemo(() => (link ? getLinkText(link) : ''), [link])

  const editLink = useCallback(() => {
    if (!link) return
    selectLinkUnit(editor, link)
    dispatch({
      type: 'edit',
      edit: { from: link.unit.from, to: link.unit.to, link, text: linkText },
    })
  }, [link, editor, linkText])

  const removeLink = useCallback(() => {
    if (!link) return
    selectLinkUnit(editor, link)
    runCommand(editor, removeLinkCommand())
    close()
  }, [link, editor, close])

  const handleUseTitle = useMemo(() => {
    if (!link || !mutable || !isLinkTextForHref(linkText, link.href)) return
    return (title: string) => {
      selectLinkUnit(editor, link)
      runCommand(editor, updateLink({ text: title }))
      close()
    }
  }, [link, editor, close, linkText, mutable])

  const previewState = useLinkPreview(link?.href, resolveLinkPreview)
  const range = edit ? (edit.link?.text ?? edit) : link?.text
  const anchor: VirtualElement | undefined = useMemo(() => {
    if (!range || !editor.wg) return
    return getVirtualElementFromRange(editor.wg, range)
  }, [range, editor])

  return (
    <LinkPopover
      anchor={anchor}
      open={state.kind === 'preview' || state.kind === 'edit'}
      onClose={close}
      onCloseComplete={() => {
        if (edit) editor.focus()
        dispatch({ type: 'closed' })
      }}
      onPopupHover={handlePointerHover}
    >
      {edit ? (
        <LinkEditContent
          key={`${edit.from}:${edit.to}`}
          edit={edit}
          resolveLinkPreview={resolveLinkPreview}
          onRemove={edit.link ? handleEditRemove : undefined}
          onSubmit={handleEditSubmit}
        />
      ) : link ? (
        <LinkInfoContent
          href={link.href}
          previewState={previewState}
          onLinkClick={onLinkClick}
          onLinkCopy={onLinkCopy}
          onEdit={mutable ? editLink : undefined}
          onRemove={mutable ? removeLink : undefined}
          onUseTitle={handleUseTitle}
        />
      ) : undefined}
    </LinkPopover>
  )
}
