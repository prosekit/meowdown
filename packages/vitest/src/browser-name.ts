export function resolveBrowserName() {
  const name = process.env.MEOWDOWN_TEST_BROWSER
  if (!name) {
    return 'chromium'
  } else if (name === 'webkit' || name === 'firefox' || name === 'chromium') {
    return name
  } else {
    throw new Error(`Unsupported browser: ${name}`)
  }
}
