// A person's photo, or their first initial when there's no photo (or it fails to load).
import { useState } from 'react'

export default function Avatar({ person, name, size }) {
  const [broken, setBroken] = useState(false)
  const n = person?.name || name || '?'
  const url = person?.photo_url
  const style = size ? { width: size, height: size, fontSize: Math.round(size * 0.42) } : undefined
  if (url && !broken) {
    return <img className="av av-img" src={url} alt="" style={style} loading="lazy" onError={() => setBroken(true)} />
  }
  return <span className="av" aria-hidden="true" style={style}>{n.slice(0, 1)}</span>
}
