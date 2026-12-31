import type { Popover } from '@base-ui/react/popover'
import { createContext } from 'react'

/**
 * The area the editor's floating menus and popovers stay inside. Same as the
 * `collisionBoundary` prop of Base UI positioners.
 */
export type CollisionBoundary = NonNullable<Popover.Positioner.Props['collisionBoundary']>

/**
 * See `EditorProps.collisionBoundary`.
 */
export const CollisionBoundaryContext = createContext<CollisionBoundary | undefined>(undefined)
