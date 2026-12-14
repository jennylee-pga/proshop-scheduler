import { kind, working } from '../lib/schedule.js'

// A shift label as a colored chip. Pass k when the label is a short code like "C6".
// req = this shift came from a request, shown with a black border.
export default function Chip({ label, k, req }) {
  const kk = k || kind(label)
  if (kk === 'off' || (!k && !working(label))) return <span className="k-off">Off</span>
  return <span className={`chip k-${kk}${req ? ' reqd' : ''}`} title={req ? 'From a request' : undefined}>{label}</span>
}
