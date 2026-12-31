import type { Widget } from 'wordgard/editor'

/**
 * Wrap a Wordgard widget spec so that a throw from `render`, `connect`, or
 * `disconnect` is reported with `reportError` instead of breaking view updates.
 */
export function guardWidgetSpec<Param>(spec: Widget.Spec<Param>): Widget.Spec<Param> {
  return {
    ...spec,
    render: (value, wg) => {
      try {
        return spec.render(value, wg)
      } catch (error) {
        reportError(error)
        return document.createElement('span')
      }
    },
    connect: spec.connect
      ? (value, dom) => {
          try {
            spec.connect?.(value, dom)
          } catch (error) {
            reportError(error)
          }
        }
      : undefined,
    disconnect: spec.disconnect
      ? (value, dom) => {
          try {
            spec.disconnect?.(value, dom)
          } catch (error) {
            reportError(error)
          }
        }
      : undefined,
  }
}
