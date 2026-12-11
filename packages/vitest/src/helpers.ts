import { server } from 'vitest/browser'

function getBrowserName() {
  const name = server.browser
  if (name === 'webkit') {
    return 'webkit'
  } else if (name === 'chromium') {
    return 'chromium'
  } else if (name === 'firefox') {
    return 'firefox'
  } else {
    throw new Error(`Unsupported browser: ${name}`)
  }
}

export function isSafari() {
  return getBrowserName() === 'webkit'
}

export function isFirefox() {
  return getBrowserName() === 'firefox'
}

export function isChromium() {
  return getBrowserName() === 'chromium'
}

export function waitForAnimationFrame(): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>()
  requestAnimationFrame(() => resolve())
  return promise
}
