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

  console.log(`[meowdown] ${browserName} is not installed, installing.`)
  const proc = x('pnpm', ['-w', 'run', `test:install:${browserName}`])
  for await (const line of proc) {
    console.log(line)
  }
}
