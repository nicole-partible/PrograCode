import type { Seg } from '../lib/meaning'

/** A sentence that mixes plain words with bits of the learner's code. */
export function Words({ text }: { text: Seg[] }) {
  return text.map((seg, index) => (typeof seg === 'string' ? seg : <code key={index}>{seg.code}</code>))
}
