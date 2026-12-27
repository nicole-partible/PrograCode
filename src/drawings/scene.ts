import type { ReactNode } from 'react'
import type { Seg } from '../lib/meaning'
import type { Line, Pointer } from './line'

/** One moment of a drawing: what to say, and which pieces of the line it’s about. */
export interface Beat {
  on: Pointer[]
  say: Seg[]
}

export interface Scene {
  beats: Beat[]
  /**
   * The picture at one beat. Things keep their place in the tree and only change where they are,
   * so moving from beat to beat animates them. -1 is just before the first beat.
   */
  draw: (beat: number) => ReactNode
  /** The beat that tells the most on its own, for the small pictures. The last one if left out. */
  still?: number
}

export type Sketch = (line: Line) => Scene
