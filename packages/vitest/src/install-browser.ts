import { existsSync } from 'node:fs'

import playwright from 'playwright'

import { exec } from 'tinyexec'

import { resolveBrowserName } from './browser-name.ts'

/**
 * Installs the browser under test when Playwright cannot find it locally.
 */
export default async function installBrowser() {
  const browserName = resolveBrowserName()
  if (existsSync(playwright[browserName].executablePath())) {
    return
  }

  const message = `[meowdown] ${browserName} is not installed, installing.`
  console.log(message)

  await exec('pnpm', ['-w', 'run', `test:install:${browserName}`], {
    stdio: 'inherit',
  })
}
