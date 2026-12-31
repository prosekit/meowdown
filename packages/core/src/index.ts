export * from './wordgard.ts'
export { placeholder as definePlaceholder } from 'wordgard/editor'
export { getIsComposing } from './utils/composition.ts'
export { loadKaTeX, renderMathInto, type KaTeXRender } from './utils/katex.ts'
export type { PositionRange } from './utils/range.ts'
export * from './extensions/wiki-embed.ts'
export type {
  PostEmbedSnapshot,
  XPostResolver,
  YouTubeVideoResolver,
} from './extensions/post-embed.ts'
export type {
  FileInfo,
  FileInfoResolver,
  FileViewOptions,
  ImageOptions,
  ImageUrlResolver,
} from './wordgard/media.ts'
export type {
  WikilinkResolver,
  WikilinkOptions,
  WikilinkResolution,
  WikilinkPayload,
  FileLinkResolver,
  FileLinkOptions,
  FileLinkPayload,
  MarkName,
} from './wordgard/inline-parser.ts'
export * from './wordgard/code-highlight.ts'
export { defineInlineCaret } from './wordgard/caret.ts'
