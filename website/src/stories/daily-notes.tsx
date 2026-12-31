import './stories.css'

import type {
  ExitBoundaryHandler,
  ImageClickHandler,
  XPostMediaClickHandler,
  YouTubeVideoClickHandler,
} from '@meowdown/core/wordgard'
import { MarkdownEditor, type EditorHandle } from '@meowdown/react'
import { clsx } from 'clsx/lite'
import { useCallback, useMemo, useRef } from 'react'

import { DemoLightbox } from '../components/demo-lightbox.tsx'
import { useDemoLightbox } from '../components/use-demo-lightbox.ts'
import { useMounted } from '../lib/use-mounted.ts'

const PAST_DAYS = 5
const FUTURE_DAYS = 1

const DAY_SEEDS: Record<number, string> = {
  [-3]: '- [x] Ship the drawer migration\n- Called the plumber about the kitchen sink',
  [-1]: '## Reading\n\nStarted *The Design of Everyday Things*. The section on [[Affordances]] maps nicely to #editor work.',
  [0]: '- [ ] Review the meowdown playground PR\n- [ ] Water the plants #home',
}

const DAY_LABEL_FORMAT = new Intl.DateTimeFormat('en', {
  weekday: 'short',
  month: 'long',
  day: 'numeric',
})

function formatDayLabel(offset: number, date: Date): string {
  const label = DAY_LABEL_FORMAT.format(date)
  return offset === 0 ? `${label} (today)` : label
}

function DailyNoteRow({
  offset,
  date,
  registerHandle,
  focusDay,
  onImageClick,
  onXPostMediaClick,
  onYouTubeVideoClick,
}: {
  offset: number
  date: Date
  registerHandle: (offset: number, handle: EditorHandle | null) => void
  focusDay: (offset: number, position: 'start' | 'end') => boolean
  onImageClick: ImageClickHandler
  onXPostMediaClick: XPostMediaClickHandler
  onYouTubeVideoClick: YouTubeVideoClickHandler
}) {
  const handleRef = useCallback(
    (handle: EditorHandle | null) => registerHandle(offset, handle),
    [registerHandle, offset],
  )

  // ArrowUp on the first line moves to the end of the previous day, ArrowDown
  // on the last line to the start of the next one. `focusDay` returns false at
  // the stream's edges, handing the key back to the editor.
  const handleExitBoundary: ExitBoundaryHandler = useCallback(
    ({ direction }) => {
      return focusDay(
        direction === 'up' ? offset - 1 : offset + 1,
        direction === 'up' ? 'end' : 'start',
      )
    },
    [focusDay, offset],
  )

  return (
    <section className="border-0 border-b border-solid border-black/8 py-6 dark:border-white/12">
      <h2
        className={clsx(
          'mb-3 cursor-pointer text-xl font-[650] tracking-[-0.01em]',
          offset === 0 ? 'text-amber-600 dark:text-amber-400' : 'text-stone-900 dark:text-stone-50',
        )}
        onClick={() => focusDay(offset, 'start')}
      >
        {formatDayLabel(offset, date)}
      </h2>
      <MarkdownEditor
        initialMarkdown={DAY_SEEDS[offset] ?? ''}
        handleRef={handleRef}
        editorClassName={offset < 0 ? 'min-h-[100px]' : 'min-h-[40vh]'}
        onExitBoundary={handleExitBoundary}
        onImageClick={onImageClick}
        onXPostMediaClick={onXPostMediaClick}
        onYouTubeVideoClick={onYouTubeVideoClick}
      />
    </section>
  )
}

export function DailyNotes() {
  const mounted = useMounted()
  const handlesRef = useRef(new Map<number, EditorHandle>())
  const { lightbox, handleImageClick, handleXPostMediaClick, handleYouTubeVideoClick } =
    useDemoLightbox()

  const days = useMemo(() => {
    const today = new Date()
    return Array.from({ length: PAST_DAYS + FUTURE_DAYS + 1 }, (_, index) => {
      const offset = index - PAST_DAYS
      const date = new Date(today)
      date.setDate(today.getDate() + offset)
      return { offset, date }
    })
  }, [])

  const registerHandle = useCallback((offset: number, handle: EditorHandle | null) => {
    if (handle) {
      handlesRef.current.set(offset, handle)
    } else {
      handlesRef.current.delete(offset)
    }
  }, [])

  const focusDay = useCallback((offset: number, position: 'start' | 'end'): boolean => {
    const handle = handlesRef.current.get(offset)
    if (!handle) return false
    handle.focus()
    // meowdown's setSelection also scrolls the caret into view.
    handle.setSelection(position)
    return true
  }, [])

  if (!mounted) return null

  return (
    <div className="mx-auto max-w-2xl p-4">
      {days.map(({ offset, date }) => (
        <DailyNoteRow
          key={offset}
          offset={offset}
          date={date}
          registerHandle={registerHandle}
          focusDay={focusDay}
          onImageClick={handleImageClick}
          onXPostMediaClick={handleXPostMediaClick}
          onYouTubeVideoClick={handleYouTubeVideoClick}
        />
      ))}
      <DemoLightbox lightbox={lightbox} />
    </div>
  )
}
