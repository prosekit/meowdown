import { useEffect, useState } from 'react'

/**
 * The settled value of `input`: `input` itself when it is not a `Promise`,
 * otherwise `undefined` until it resolves. A rejection stays `undefined` and is
 * reported with `console.warn`, since the caller has no other way to see it. A
 * new `input` discards the previous `Promise`'s result at once, so a stale
 * value never shows for a newer input. Callers memoize `input`, or a fresh
 * `Promise` on every render never settles.
 */
export function useMaybePromise<T>(input: T | Promise<T>): T | undefined {
  const [settled, setSettled] = useState<{ promise: Promise<T>; value: T } | null>(null)

  let inputPromise: Promise<T> | undefined
  let inputValue: T | undefined
  if (input instanceof Promise) {
    inputPromise = input
  } else {
    inputValue = input
  }

  useEffect(() => {
    if (!inputPromise) {
      return
    }
    let active = true
    inputPromise.then(
      (value) => {
        if (active) {
          setSettled({ promise: inputPromise, value })
        }
      },
      (error: unknown) => {
        if (active) {
          console.warn('[meowdown] useMaybePromise input rejected:', error)
        }
      },
    )
    return () => {
      active = false
    }
  }, [inputPromise])
  if (inputValue !== undefined) {
    return inputValue
  }
  if (settled && settled.promise === inputPromise) {
    return settled.value
  }
  return undefined
}
