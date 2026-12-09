import { kind, working } from '../lib/schedule.js'

// A shift label as a colored chip. Pass k when the label is a short code like "C6".
export default function Chip({ label, k }) {
  const kk = k || kind(label)
  if (kk === 'off' || (!k && !working(label))) return <span className="k-off">Off</span>
  return <span className={`chip k-${kk}`}>{label}</span>
}
