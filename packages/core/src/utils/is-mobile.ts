function detectMobile(): boolean {
  if (typeof navigator === 'undefined') return false
  const { userAgent, vendor, maxTouchPoints } = navigator
  // iPadOS reports a desktop user agent.
  const isAppleTouch = /Apple Computer/.test(vendor) && maxTouchPoints > 2
  return isAppleTouch || /Android\b|Mobile\/\w+/.test(userAgent)
}

/**
 * Whether the platform is iOS, iPadOS, or Android, whose virtual keyboards
 * report Enter only as `beforeinput`.
 */
export const isMobile: boolean = /* @__PURE__ */ detectMobile()
