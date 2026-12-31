import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import {
  formatSelectionSteps,
  getSelectionSnapshot,
  setupFixture,
  traceKeySelection,
  type Fixture,
} from './caret-fixture.ts'
import type { MarkMode } from './caret-fixture.ts'
import { resolveWikilinkAlias } from './marks-fixture.ts'

const editorRoot = page.locate('wg-content')
const label = editorRoot.getByTestId('wikilink')

// A factory for an editor in `mode` showing the wikilink `[[Note]]`, one atom
// caret stop in every mark mode. `text` places the caret with a `<a>` tag.
function setupMode(mode: MarkMode): (text: string) => Fixture {
  return (text: string) => {
    const fixture = setupFixture({ extensionOptions: { markMode: mode } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph(text)))
    fixture.view.focus()
    return fixture
  }
}

const ALL_MODES: MarkMode[] = ['hide', 'focus', 'show']
const LABEL_MODES: MarkMode[] = ['hide', 'focus']

describe.each(ALL_MODES)('wikilink rendering in %s mode', (mode) => {
  it('renders the target as the label', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: mode } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('see [[Note]] here')))
    await expect.element(label).toHaveTextContent('Note')
  })

  it('renders one label per unit when two identical wikilinks touch', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: mode } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('see [[Note]][[Note]] here')))
    await expect.element(label.first()).toHaveTextContent('Note')
    expect(label.all()).toHaveLength(2)
  })

  it('renders the label the host resolver returns', async () => {
    using fixture = setupFixture({
      extensionOptions: { markMode: mode, resolveWikilink: resolveWikilinkAlias },
    })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('see [[Note|My Note]] here')))
    await expect.element(label).toHaveTextContent('My Note')
  })

  it('renders the label in show mode', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: mode } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('see [[Note]] here')))
    await expect.element(label).toBeVisible()
    await expect.element(label).toHaveTextContent('Note')
  })

  it('renders the preview as a plain inline', async () => {
    const setup = setupMode(mode)
    const longTarget = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ')
    using fixture = setup(`before [[${longTarget}]]<a>`)
    await expect.element(label).toBeVisible()

    void fixture
    const preview = label.element()
    expect(getComputedStyle(preview).display).toBe('inline')
  })
})

// A wikilink is one caret stop in every mode: arrowing onto it selects the whole
// `[[Note]]`, the next arrow steps past, and Backspace deletes it as a unit. The
// selection positions are identical across modes; only the rendering differs.
describe.each(ALL_MODES)('wikilink caret navigation in %s mode', (mode) => {
  const setup = setupMode(mode)

  it('ArrowRight selects the wikilink, then steps past into CD', async () => {
    using fixture = setup('A<a>B[[Note]]CD')
    expect(await traceKeySelection(fixture, 'ArrowRight', 5)).toMatchInlineSnapshot(`
      [
        "A┃B[[Note]]CD",
        "AB┃[[Note]]CD",
        "AB❰[[Note]]❱CD",
        "AB[[Note]]┃CD",
        "AB[[Note]]C┃D",
        "AB[[Note]]CD┃",
      ]
    `)
  })

  it('ArrowLeft selects the wikilink, then collapses to its left edge', async () => {
    using fixture = setup('AB[[Note]]C<a>D')
    expect(await traceKeySelection(fixture, 'ArrowLeft', 3)).toMatchInlineSnapshot(`
      [
        "AB[[Note]]C┃D",
        "AB[[Note]]┃CD",
        "AB❰[[Note]]❱CD",
        "AB┃[[Note]]CD",
      ]
    `)
  })

  it('Backspace deletes the wikilink as a unit, plain text one char', async () => {
    expect([
      await traceKeyAt(setup, 'A<a>B[[Note]]CD', 'Backspace'),
      await traceKeyAt(setup, 'AB<a>[[Note]]CD', 'Backspace'),
      await traceKeyAt(setup, 'AB[[Note]]<a>CD', 'Backspace'),
      await traceKeyAt(setup, 'AB[[Note]]C<a>D', 'Backspace'),
    ]).toMatchInlineSnapshot(`
      [
        "A┃B[[Note]]CD  ->  ┃B[[Note]]CD",
        "AB┃[[Note]]CD  ->  A┃[[Note]]CD",
        "AB[[Note]]┃CD  ->  AB┃CD",
        "AB[[Note]]C┃D  ->  AB[[Note]]┃D",
      ]
    `)
  })
})

// A selected wikilink rings its rendered label. Checked in hide and focus mode;
// show mode behaves the same.
describe.each(LABEL_MODES)('wikilink selection ring in %s mode', (mode) => {
  const setup = setupMode(mode)

  it('rings the label only while the wikilink is selected', async () => {
    using fixture = setup('AB<a>[[Note]]CD')

    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"AB┃[[Note]]CD"`)
    await expect.element(label).toHaveStyle({ outlineStyle: 'none' })

    await userEvent.keyboard('{ArrowRight}')
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"AB❰[[Note]]❱CD"`)
    await expect.element(label).toHaveStyle({ outlineStyle: 'solid' })

    await userEvent.keyboard('{ArrowRight}')
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"AB[[Note]]┃CD"`)
    await expect.element(label).toHaveStyle({ outlineStyle: 'none' })
  })

  it('rings the label when selected from its right edge', async () => {
    using fixture = setup('AB[[Note]]<a>CD')

    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"AB[[Note]]┃CD"`)
    await expect.element(label).toHaveStyle({ outlineStyle: 'none' })

    await userEvent.keyboard('{ArrowLeft}')
    expect(getSelectionSnapshot(fixture.state)).toMatchInlineSnapshot(`"AB❰[[Note]]❱CD"`)
    await expect.element(label).toHaveStyle({ outlineStyle: 'solid' })
  })
})

// Vertical caret motion must walk through a paragraph containing a wikilink,
describe('wikilink vertical caret navigation', () => {
  async function run(mode: MarkMode): Promise<string> {
    using fixture = setupFixture({ extensionOptions: { markMode: mode } })
    const { n } = fixture
    fixture.set(
      n.doc(
        n.paragraph('paragraph <a>1'),
        n.paragraph('paragraph 2 [[WIKILINK]] text'),
        n.paragraph('paragraph 3 [[WIKILINK]]'),
        n.paragraph('paragraph 4'),
      ),
    )
    fixture.view.focus()
    return formatSelectionSteps(await traceKeySelection(fixture, 'ArrowDown', 7))
  }

  it('can ArrowDown from the first paragraph to the last paragraph in hide mode', async () => {
    expect(await run('hide')).toMatchInlineSnapshot(`
      """
      paragraph ┃1
      paragraph 2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph 4
      ----------
      paragraph 1
      paragraph ┃2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph 4
      ----------
      paragraph 1
      paragraph 2 [[WIKILINK]] text
      paragraph ┃3 [[WIKILINK]]
      paragraph 4
      ----------
      paragraph 1
      paragraph 2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph ┃4
      ----------
      paragraph 1
      paragraph 2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph 4┃
      """
    `)
  })
  it('can ArrowDown from the first paragraph to the last paragraph in show mode', async () => {
    expect(await run('show')).toMatchInlineSnapshot(`
      """
      paragraph ┃1
      paragraph 2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph 4
      ----------
      paragraph 1
      paragraph ┃2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph 4
      ----------
      paragraph 1
      paragraph 2 [[WIKILINK]] text
      paragraph ┃3 [[WIKILINK]]
      paragraph 4
      ----------
      paragraph 1
      paragraph 2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph ┃4
      ----------
      paragraph 1
      paragraph 2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph 4┃
      """
    `)
  })
  it('can ArrowDown from the first paragraph to the last paragraph in focus mode', async () => {
    expect(await run('focus')).toMatchInlineSnapshot(`
      """
      paragraph ┃1
      paragraph 2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph 4
      ----------
      paragraph 1
      paragraph ┃2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph 4
      ----------
      paragraph 1
      paragraph 2 [[WIKILINK]] text
      paragraph ┃3 [[WIKILINK]]
      paragraph 4
      ----------
      paragraph 1
      paragraph 2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph ┃4
      ----------
      paragraph 1
      paragraph 2 [[WIKILINK]] text
      paragraph 3 [[WIKILINK]]
      paragraph 4┃
      """
    `)
  })
})

async function traceKeyAt(
  setup: (text: string) => Fixture,
  text: string,
  key: string,
): Promise<string> {
  using fixture = setup(text)
  const before = getSelectionSnapshot(fixture.state)
  await userEvent.keyboard(`{${key}}`)
  return `${before}  ->  ${getSelectionSnapshot(fixture.state)}`
}
