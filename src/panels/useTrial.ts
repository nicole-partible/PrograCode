import { type RefObject, useEffect, useRef, useState } from 'react'
import type { Found } from '../drawings/found'
import { type Run, tryOut } from '../drawings/trial'
import type { Language } from '../languages/types'
import type { Meaning } from '../lib/meaning'
import type { Runner } from '../runner/runner'

/** How long typing has to stop before the program is tried. */
const PAUSE = 150
/** How much longer it waits after each program that got stuck, because getting over that takes a while. */
const TIMES_LONGER = 12
const LONGEST = 60_000

/**
 * Tries the program out quietly whenever it changes, to find out what’s in each box.
 * Until that’s done it goes by the last try, which is still right about most lines.
 */
export function useTrial(runner: RefObject<Runner | null>, language: Language, lines: string[], meanings: Meaning[], isOn: boolean): Found | null {
  const [found, setFound] = useState<Found | null>(null)
  const pause = useRef(PAUSE)

  useEffect(() => {
    if (!isOn) return
    let isOld = false
    const run: Run = async (source, limits) => {
      if (isOld || !runner.current) return null
      const result = await runner.current.run({ language: language.id, source, inputs: [], seed: 1, limits })
      const isStuck = result.reason === 'time' && !result.steps.length
      pause.current = isStuck ? Math.min(pause.current * TIMES_LONGER, LONGEST) : PAUSE
      return isOld || isStuck ? null : result
    }
    const timer = setTimeout(() => {
      // Whatever goes wrong here isn’t something the learner asked for, so nothing is said about it.
      tryOut(language, lines, meanings, run).then((latest) => !isOld && latest && setFound(latest), () => {})
    }, pause.current)
    return () => {
      isOld = true
      clearTimeout(timer)
    }
  }, [runner, language, lines, meanings, isOn])

  return found
}
