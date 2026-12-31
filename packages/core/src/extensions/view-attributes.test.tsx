import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { Wordgard } from 'wordgard/editor'

import { CONTENT_CLASS } from '../class-names.ts'
import { configuredEditor as setupFixture } from '../wordgard/config-fixture.ts'

const root = page.locate('wg-content')

describe('defineViewAttributes', () => {
  it('gives the editable root the content class from the first paint', async () => {
    using fixture = setupFixture()
    void fixture
    await expect.element(root).toHaveClass(CONTENT_CLASS)
  })

  it('applies the gutter padding the content class carries', () => {
    using fixture = setupFixture()
    expect(getComputedStyle(fixture.dom).paddingLeft).not.toBe('0px')
  })

  it('adds a host class alongside the built-in ones', async () => {
    using fixture = setupFixture()
    fixture.handle.install(Wordgard.contentAttributes.of({ class: 'host-class' }))

    await expect.element(root).toHaveAttribute('role', 'textbox')
    await expect.element(root).toHaveClass(CONTENT_CLASS)
    await expect.element(root).toHaveClass('host-class')
  })

  it('drops the host class when the extension is removed', async () => {
    using fixture = setupFixture()
    const dispose = fixture.handle.install(Wordgard.contentAttributes.of({ class: 'host-class' }))
    await expect.element(root).toHaveClass('host-class')

    dispose()

    await expect.element(root).not.toHaveClass('host-class')
    await expect.element(root).toHaveClass(CONTENT_CLASS)
  })
})
