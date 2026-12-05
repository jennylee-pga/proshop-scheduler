import { kind, working } from '../lib/schedule.js'

export default function Chip({ label }) {
  if (!working(label)) return <span className="k-off">Off</span>
  return <span className={`chip k-${kind(label)}`}>{label}</span>
}
