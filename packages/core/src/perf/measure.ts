import { noop } from '@ocavue/utils'
import type {} from '@vitest/browser-playwright'
import { cdp } from 'vitest/browser'

import { createPerfEditor, serialize, type PerfEditor } from './adapter.ts'
import { buildMarkdown, TARGETS } from './markdown.ts'

const TYPED_TEXT = 'the quick brown fox jumps over the lazy dog while seven bright cats watch '
  .repeat(2)
  .slice(0, 100)
const CHANGE_TIMEOUT_MS = 10_000
const SETTLE_MS = 500

interface Summary {
  median: number
  p95: number
  max: number
  mean: number
}

export interface LoadResult {
  markdownChars: number
  topLevelNodes: number
  domElements: number
  runs: number
  parseMs: Summary
  createMs: Summary
  /**
   * Load the parsed document into the editor state, before the mount.
   */
  setDocMs: Summary
  mountMs: Summary
  layoutMs: Summary
  /**
   * Create, load, mount, and render two frames. It does not include the parse.
   */
  createToFrameMs: Summary
  serializeMs: Summary
  /**
   * Both engines must give the same digest of the serialized Markdown.
   */
  serializedSha256: string
}

export interface KeyResult {
  keys: number
  /**
   * From the `keydown` event to the new state, the updated DOM, and a forced layout.
   */
  latencyMs: Summary
  /**
   * `latencyMs` plus the frame callbacks, style, layout, and paint of the next frame. It excludes the wait for the frame.
   */
  workMs: Summary
  /**
   * From the `keydown` event to the end of the next rendered frame, including the wait for the frame.
   */
  frameMs: Summary
  /**
   * Whether the document has the expected text after the last key.
   */
  correct: boolean
}

export type Outcome<T> = T | { error: string }

export interface SizeResult {
  load: Outcome<LoadResult>
  keys: Record<string, Outcome<KeyResult>>
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function summarize(samples: readonly number[]): Summary {
  const sorted = samples.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const median =
    sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
  const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1]
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length
  return { median: round(median), p95: round(p95), max: round(sorted.at(-1)!), mean: round(mean) }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      channel.port1.close()
      resolve()
    }
    channel.port2.postMessage(undefined)
  })
}

async function nextFrame(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(resolve))
  await nextTask()
}

async function settle(): Promise<void> {
  await sleep(SETTLE_MS)
  await nextFrame()
  await nextFrame()
}

function toErrorMessage(error: Error): string {
  return `${error.name}: ${error.message}`.slice(0, 500)
}

async function attempt<T>(run: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return await run()
  } catch (error) {
    return { error: toErrorMessage(error instanceof Error ? error : new Error(String(error))) }
  }
}

async function digest(text: string): Promise<string> {
  const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return new Uint8Array(buffer).toHex()
}

function forceLayout(element: HTMLElement): void {
  element.getBoundingClientRect()
}

async function measureLoad(markdown: string, runs: number): Promise<LoadResult> {
  const samples = {
    parse: [] as number[],
    create: [] as number[],
    setDoc: [] as number[],
    mount: [] as number[],
    layout: [] as number[],
    createToFrame: [] as number[],
    serialize: [] as number[],
  }
  let topLevelNodes = 0
  let domElements = 0
  let serialized = ''

  for (let i = 0; i < runs; i++) {
    await settle()

    const createStart = performance.now()
    const editor = createPerfEditor()
    const createTime = performance.now() - createStart
    try {
      const parseStart = performance.now()
      const doc = editor.parse(markdown)
      samples.parse.push(performance.now() - parseStart)
      await nextFrame()

      const setDocStart = performance.now()
      editor.setDoc(doc)
      const mountStart = performance.now()
      editor.mount()
      const layoutStart = performance.now()
      forceLayout(editor.contentElement)
      const layoutEnd = performance.now()
      await new Promise((resolve) => requestAnimationFrame(resolve))
      await nextFrame()
      const frameEnd = performance.now()
      samples.create.push(createTime)
      samples.setDoc.push(mountStart - setDocStart)
      samples.mount.push(layoutStart - mountStart)
      samples.layout.push(layoutEnd - layoutStart)
      samples.createToFrame.push(createTime + frameEnd - setDocStart)

      const serializeStart = performance.now()
      serialized = serialize(editor.getDoc())
      samples.serialize.push(performance.now() - serializeStart)

      topLevelNodes = editor.getTopLevelNodeCount()
      domElements = editor.contentElement.querySelectorAll('*').length
    } finally {
      editor.destroy()
    }
  }

  return {
    markdownChars: markdown.length,
    topLevelNodes,
    domElements,
    runs,
    parseMs: summarize(samples.parse),
    createMs: summarize(samples.create),
    setDocMs: summarize(samples.setDoc),
    mountMs: summarize(samples.mount),
    layoutMs: summarize(samples.layout),
    createToFrameMs: summarize(samples.createToFrame),
    serializeMs: summarize(samples.serialize),
    serializedSha256: await digest(serialized),
  }
}

interface KeySpec {
  key: string
  code: string
  windowsVirtualKeyCode: number
  text?: string
  commands?: string[]
}

const ENTER: KeySpec = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }
// Chromium on macOS deletes only through an editing command.
const BACKSPACE: KeySpec = {
  key: 'Backspace',
  code: 'Backspace',
  windowsVirtualKeyCode: 8,
  commands: ['deleteBackward'],
}

function getCharacterKey(character: string): KeySpec {
  const isSpace = character === ' '
  const upper = character.toUpperCase()
  return {
    key: character,
    code: isSpace ? 'Space' : `Key${upper}`,
    windowsVirtualKeyCode: upper.charCodeAt(0),
    text: character,
  }
}

interface KeySample {
  latency: number
  work: number
  frame: number
}

/**
 * Wait until the document changed and the browser finished its own part of the
 * input. An editor can change its state in `beforeinput` and still let the
 * browser insert the text, so a flush before the `input` event is too early.
 */
async function waitForChange(editor: PerfEditor): Promise<void> {
  const controller = new AbortController()
  const { signal } = controller
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    // The continuation is a microtask: it runs before the browser can render a frame,
    // and after the synchronous work of the editor.
    await new Promise<void>((resolve, reject) => {
      let changed = false
      let nativeInputPending = false
      const check = () => {
        if (changed && !nativeInputPending) resolve()
      }
      window.addEventListener(
        'beforeinput',
        () => {
          nativeInputPending = true
        },
        { capture: true, signal },
      )
      window.addEventListener(
        'beforeinput',
        (event) => {
          nativeInputPending = !event.defaultPrevented
          check()
        },
        { signal },
      )
      window.addEventListener(
        'input',
        () => {
          nativeInputPending = false
          check()
        },
        { signal },
      )
      editor.setDocChangeHandler(() => {
        changed = true
        check()
      })
      timer = setTimeout(
        () => reject(new Error('the key did not change the document')),
        CHANGE_TIMEOUT_MS,
      )
    })
  } finally {
    clearTimeout(timer)
    controller.abort()
    editor.setDocChangeHandler(undefined)
  }
}

/**
 * Wait for the next document change, then finish the DOM update and the layout.
 */
async function measureChange(editor: PerfEditor): Promise<KeySample> {
  const start = performance.now()
  let frameStart: number | undefined
  const watchFrame = () => {
    requestAnimationFrame(() => {
      frameStart = performance.now()
    })
  }
  // Registered before the editor handles the key, so it runs before the frame callbacks of the editor.
  watchFrame()

  await waitForChange(editor)
  editor.flush()
  forceLayout(editor.contentElement)
  const latency = performance.now() - start

  if (frameStart != null) {
    frameStart = undefined
    watchFrame()
  }
  await nextFrame()
  const end = performance.now()
  return { latency, work: latency + end - (frameStart ?? end), frame: end - start }
}

async function pressKey(
  editor: PerfEditor,
  { text, commands, ...key }: KeySpec,
): Promise<KeySample> {
  let measured: Promise<KeySample> | undefined
  const controller = new AbortController()
  window.addEventListener(
    'keydown',
    () => {
      measured ??= measureChange(editor)
      measured.catch(noop)
    },
    { capture: true, signal: controller.signal },
  )
  try {
    await cdp().send('Input.dispatchKeyEvent', {
      type: text == null ? 'rawKeyDown' : 'keyDown',
      ...key,
      ...(text == null ? {} : { text, unmodifiedText: text }),
      ...(commands == null ? {} : { commands }),
    })
    await cdp().send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
    if (!measured) throw new Error('the page received no keydown event')
    return await measured
  } finally {
    controller.abort()
  }
}

interface Scenario {
  target: string
  keys: readonly KeySpec[]
  isCorrect: (textBefore: string, textAfter: string) => boolean
}

const TYPED_KEYS = Array.from(TYPED_TEXT, getCharacterKey)

function defineTyping(target: string): Scenario {
  return {
    target,
    keys: TYPED_KEYS,
    isCorrect: (_textBefore, textAfter) => textAfter.includes(target + TYPED_TEXT),
  }
}

const SCENARIOS: Record<string, Scenario> = {
  typeParagraph: defineTyping(TARGETS.plain),
  typeManyMarks: defineTyping(TARGETS.marks),
  typeListItem: defineTyping(TARGETS.listItem),
  typeTableCell: defineTyping(TARGETS.tableCell),
  typeCodeBlock: defineTyping(TARGETS.codeBlock),
  enter: {
    target: TARGETS.enter,
    keys: Array.from({ length: 50 }, () => ENTER),
    // Only some engines put a line break between two blocks in the text.
    isCorrect: (textBefore, textAfter) => {
      return textBefore.replaceAll('\n', '') === textAfter.replaceAll('\n', '')
    },
  },
  backspace: {
    target: TARGETS.backspace,
    keys: Array.from({ length: 100 }, () => BACKSPACE),
    isCorrect: (textBefore, textAfter) => textBefore.length - textAfter.length === 100,
  },
}

async function runScenario(editor: PerfEditor, scenario: Scenario): Promise<KeyResult> {
  editor.setCaretAfter(scenario.target)
  await settle()
  const textBefore = editor.getText()
  const nodesBefore = editor.getTopLevelNodeCount()
  const samples: KeySample[] = []
  for (const key of scenario.keys) {
    samples.push(await pressKey(editor, key))
  }
  const addedNodes = editor.getTopLevelNodeCount() - nodesBefore
  const expectedNodes = scenario.keys[0] === ENTER ? scenario.keys.length : 0
  return {
    keys: scenario.keys.length,
    latencyMs: summarize(samples.map((sample) => sample.latency)),
    workMs: summarize(samples.map((sample) => sample.work)),
    frameMs: summarize(samples.map((sample) => sample.frame)),
    correct: addedNodes === expectedNodes && scenario.isCorrect(textBefore, editor.getText()),
  }
}

async function measureKeys(markdown: string): Promise<Record<string, Outcome<KeyResult>>> {
  const results: Record<string, Outcome<KeyResult>> = {}
  let editor: PerfEditor | undefined
  try {
    for (const [name, scenario] of Object.entries(SCENARIOS)) {
      const result = await attempt(async () => {
        if (!editor) {
          const created = createPerfEditor()
          editor = created
          created.setDoc(created.parse(markdown))
          created.mount()
        }
        return await runScenario(editor, scenario)
      })
      results[name] = result
      if ('error' in result) {
        // A failed key can leave a broken view, so the next scenario gets a new one.
        const broken = editor
        editor = undefined
        await attempt(async () => broken?.destroy())
      }
    }
  } finally {
    const last = editor
    await attempt(async () => last?.destroy())
  }
  return results
}

export async function measureSize(size: number, loadRuns: number): Promise<SizeResult> {
  const markdown = buildMarkdown(size)
  const load = await attempt(() => measureLoad(markdown, loadRuns))
  const keys = await measureKeys(markdown)
  return { load, keys }
}
