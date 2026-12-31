export type { CollisionBoundary } from './components/collision-boundary.ts'
export { MarkdownEditor, type EditorMode, type EditorProps } from './components/wordgard-editor.tsx'

export {
  MarkdownView,
  type MarkdownViewProps,
  type TaskClickHandler,
  type TaskClickPayload,
} from './components/markdown-view.tsx'
export { LightboxFrame, type LightboxFrameProps } from './components/lightbox-frame.tsx'
export { LightboxImage, type LightboxImageProps } from './components/lightbox-image.tsx'
export { LightboxRoot, type LightboxRootProps } from './components/lightbox-root.tsx'
export { LightboxVideo, type LightboxVideoProps } from './components/lightbox-video.tsx'
export {
  WikilinkHoverCard,
  type WikilinkHoverCardProps,
} from './components/wikilink-hover-card.tsx'
export {
  useLightbox,
  type LightboxCloseOptions,
  type LightboxController,
  type LightboxFrameItem,
  type LightboxImageItem,
  type LightboxItem,
  type LightboxVideoItem,
} from './hooks/use-lightbox.ts'
export type { TimeFormat } from './utils/date-format.ts'
export type {
  EditorStateSnapshot,
  PendingReplacementResolveHandler,
  SelectionMenuContext,
  SelectionMenuItem,
  SelectionMenuSearchHandler,
  SlashMenuItem,
  SlashMenuSearchHandler,
  TagItem,
  TagSearchHandler,
  WikilinkItem,
  WikilinkSearchHandler,
} from './components/types.ts'

export type { SelectionJSON } from './components/types.ts'
export type {
  LinkPreview,
  LinkPreviewResolver,
  XPostResolver,
  YouTubeVideoResolver,
} from '@meowdown/core'
export { useEditor, useExtension, useKeymap } from './hooks/wordgard.ts'
export type ReactNodeViewComponent = import('react').ComponentType<
  import('@meowdown/core/wordgard').CodeBlockViewProps
>
export type { EditorHandle } from './components/wordgard-editor.tsx'
export type { SelectionHint } from '@meowdown/core/wordgard'
export { insertTrigger } from './components/wordgard-autocomplete.tsx'
