const platform = typeof navigator === 'undefined' ? undefined : navigator.platform

/**
 * Whether the current platform is an Apple platform (macOS, iOS, or iPadOS).
 */
export const isApple: boolean = platform ? /Mac|iP(?:hone|[ao]d)/.test(platform) : false

/**
 * Whether the platform's mod key is held on `event`: `Command` on Apple, `Ctrl` elsewhere.
 */
export function isModEvent(
  event: MouseEvent | KeyboardEvent | TouchEvent | { metaKey: boolean; ctrlKey: boolean },
): boolean {
  return isApple ? event.metaKey : event.ctrlKey
}
