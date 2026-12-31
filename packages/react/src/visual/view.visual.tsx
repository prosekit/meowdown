import '../testing/index.ts'

import { expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { MarkdownView } from '../components/markdown-view.tsx'
import { unhover } from '../testing/mouse.ts'
import { expectScreenshots, renderVisual } from '../testing/visual.tsx'

import { SCENARIOS } from './scenarios.ts'

const pmRoot = page.locate('.meowdown-content')

for (const scenario of SCENARIOS) {
  it(scenario.name, async () => {
    await unhover()
    await renderVisual(<MarkdownView markdown={scenario.markdown} />)
    await expect.element(pmRoot).toBeVisible()
    await expectScreenshots(scenario.name)
  })
}
