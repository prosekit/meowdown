import { existsSync } from 'node:fs'

import playwright from 'playwright'
import { x } from 'tinyexec'

import { resolveBrowserName } from './browser-name.ts'

/**
 * Installs the browser under test when Playwright cannot find it locally.
 */
export default async function installBrowser() {
  const browserName = resolveBrowserName()
  if (existsSync(playwright[browserName].executablePath())) {
    return
  }

  console.log(`[meowdown] Installing ${browserName}...`)

  const proc = x('pnpm', ['-w', 'run', `test:install:${browserName}`], { throwOnError: true })
  for await (const line of proc) {
    console.log(line)
  }

  console.log(`[meowdown] Installed ${browserName} successfully.`)
}
