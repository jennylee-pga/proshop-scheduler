import { code, fmt, hasShifts, info, issues, kind, leadOf, slotNum, stationList, stationOf, todayIso, working } from '../lib/schedule.js'

export default function DayView({ ctx }) {
  const { days, types, me, isManager } = ctx
  if (!days.length) return <p className="muted">No days in this month yet.</p>
  const T = todayIso()
  const idx = Math.max(0, days.findIndex((d) => d.date === ctx.cur))
  const d = days[idx]
  const step = (k) => { const n = days[idx + k]; if (n) ctx.setCur(n.date) }

  const head = (
    <>
      <div className="step">
        <button className="btn" type="button" onClick={() => step(-1)} disabled={idx === 0} aria-label="Previous day">‹ Prev</button>
        <h2>{fmt(d.date, true)}{d.date === T && <> <span className="ev">Today</span></>}</h2>
        <button className="btn" type="button" onClick={() => step(1)} disabled={idx === days.length - 1} aria-label="Next day">Next ›</button>
      </div>
      <div className="row-flex" style={{ justifyContent: 'center' }}>
        {(d.events || []).map((e) => <span className="ev" key={e}>{e}</span>)}
        {d.date !== T && days.some((x) => x.date === T) && <button className="btn sm ghost" type="button" onClick={() => ctx.setCur(T)}>Jump to today</button>}
        {isManager && <button className="btn sm" type="button" onClick={() => ctx.openDay(d.date)}>Edit day</button>}
      </div>
    </>
  )

  if (d.closed || !hasShifts(d)) {
    return <>{head}<div className="closed"><b>{d.banner || (d.closed ? 'Closed' : 'No shifts posted')}</b><span className="muted">No regular shifts this day.</span></div></>
  }

  const iss = issues(d)
  const entries = Object.entries(d.shifts || {})
  const amOff = !working((d.shifts || {})[me.name])
  const crew = (k, title) => {
    const g = entries.filter(([, l]) => kind(l) === k).sort((a, b) => slotNum(a[1]) - slotNum(b[1]))
    const t = types.find((x) => x.kind === k)
    return (
      <div className="card">
        <h3>{title} <span className="muted small cond">{t ? `${t.start_time} – ${t.end_time}` : ''} · {g.length} on</span></h3>
        <ul className="crew">
          {g.length ? g.map(([n, l]) => {
            const i = info(types, l)
            return (
              <li key={n} className={n === me.name ? 'me' : ''}>
                <span className={`chip k-${k}`}>{l}</span>
                <span className="nm">{n}{leadOf(types, l) && <span className="muted small"> · {leadOf(types, l).toLowerCase()}</span>}</span>
                <span className="ln">{i.lunch ? `Lunch ${i.lunch}` : 'No lunch set'}</span>
              </li>
            )
          }) : <li className="muted">Nobody</li>}
        </ul>
      </div>
    )
  }
  const off = entries.filter(([, l]) => !working(l)).map(([n]) => n)

  return (
    <>
      {head}
      {iss.length > 0 && (
        <div className="warn">
          {iss.map((i, k) => (
            <div key={k}>⚠ {i.msg}
              {i.t === 'open' && amOff && me.on_schedule && d.date >= T &&
                <> <button className="btn sm" type="button" onClick={() => ctx.openRequest('pickup', d.date, i.slot)}>I'll take it</button></>}
            </div>
          ))}
        </div>
      )}
      <div className="cols">{crew('open', 'Openers')}{crew('close', 'Closers')}{types.some((t) => t.kind === 'mid') && crew('mid', 'Mids')}</div>
      <Stations d={d} types={types} me={me} />
      <p className="muted" style={{ marginTop: 14 }}><b>Off today:</b> {off.length ? off.join(', ') : 'nobody'}</p>
    </>
  )
}

// Who is at each station before and after their lunch. Everyone moves to a new station after lunch.
function Stations({ d, types, me }) {
  const list = stationList(types)
  if (!list.length) return null
  const am = {}, pm = {}
  for (const [n, l] of Object.entries(d.shifts || {})) {
    if (!working(l)) continue
    const s = stationOf(types, d, l)
    if (s.am) (am[s.am] = am[s.am] || []).push([n, l])
    if (s.pm) (pm[s.pm] = pm[s.pm] || []).push([n, l])
  }
  const cell = (xs) => {
    if (!xs?.length) return <td className="empty">Nobody</td>
    return (
      <td>
        {xs.sort((a, b) => slotNum(a[1]) - slotNum(b[1])).map(([n, l]) => (
          <span key={n} className={`who${n === me.name ? ' me' : ''}`}><span className={`chip k-${kind(l)}`} style={{ fontSize: 15 }}>{code(l)}</span>{n}</span>
        ))}
      </td>
    )
  }
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Stations</h3>
      <p className="muted small" style={{ marginTop: 0 }}>Shifts start at different times, so two names in a box usually means one hands off to the other.</p>
      <div style={{ overflowX: 'auto' }}>
        <table className="stn">
          <thead><tr><th>Station</th><th>Before lunch</th><th>After lunch</th></tr></thead>
          <tbody>{list.map((s) => <tr key={s}><th>{s}</th>{cell(am[s])}{cell(pm[s])}</tr>)}</tbody>
        </table>
      </div>
    </div>
  )
}
