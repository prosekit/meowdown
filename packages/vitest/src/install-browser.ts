import { execSync } from 'node:child_process'
import { existsSync } from 'node:fs'

import playwright from 'playwright'

import { resolveBrowserName } from './browser-name.ts'

/**
 * Installs the browser under test when Playwright cannot find it locally.
 */
export default function installBrowser() {
  const browserName = resolveBrowserName()
  if (existsSync(playwright[browserName].executablePath())) return

  const command = `pnpm -w run test:install:${browserName}`
  const message = `[meowdown] ${browserName} is not installed, running \`${command}\``
  process.stdout.write(message)
  process.stdout.write('\n')

  execSync(command, { stdio: 'inherit' })
}
