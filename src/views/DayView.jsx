import { approvedOff, isRequested } from '../lib/rules.js'
import { KIND_NAME, clock, code, eventLeads, eventsText, fmt, hasShifts, info, issues, kind, leadOf, slotNum, stationList, stationOf, todayIso, working } from '../lib/schedule.js'

export default function DayView({ ctx }) {
  const { days, types, me, isManager } = ctx
  if (!days.length) return <p className="muted">No days in this month yet.</p>
  const T = todayIso()
  const idx = Math.max(0, days.findIndex((d) => d.date === ctx.cur))
  const d = days[idx]
  const step = (k) => { const n = days[idx + k]; if (n) ctx.setCur(n.date) }
  const ev = eventsText(d)

  const head = (
    <>
      <div className="step">
        <button className="stepbtn" type="button" onClick={() => step(-1)} disabled={idx === 0} aria-label="Previous day">‹</button>
        <div className="step-title">
          <h2>{fmt(d.date, true)}</h2>
          {(d.date === T || ev) && <div className="step-sub">{d.date === T ? 'Today' : ''}{d.date === T && ev ? ' · ' : ''}{ev}</div>}
        </div>
        <button className="stepbtn" type="button" onClick={() => step(1)} disabled={idx === days.length - 1} aria-label="Next day">›</button>
      </div>
      <div className="row-flex" style={{ justifyContent: 'center' }}>
        {d.date !== T && days.some((x) => x.date === T) && <button className="btn sm ghost" type="button" onClick={() => ctx.setCur(T)}>Jump to today</button>}
        {isManager && <button className="btn sm" type="button" onClick={() => ctx.openDay(d.date)}>Edit day</button>}
      </div>
    </>
  )

  if (d.closed || !hasShifts(d)) {
    return <>{head}<div className="closed"><b>{d.banner || (d.closed ? 'Closed' : 'No shifts posted')}</b><span className="muted">No regular shifts this day.</span></div></>
  }

  // Staff only see shifts that need cover (so they can offer to take one), not conflicts to fix.
  const iss = issues(d).filter((i) => isManager || i.t === 'open')
  const entries = Object.entries(d.shifts || {})
  const amOff = !working((d.shifts || {})[me.name])
  const reqOff = approvedOff(ctx.reqs, ctx.dayReqs)
  const evLead = eventLeads(d)

  // One card per kind of shift. Lunches go out in pairs, so the lunch time is shown once above each pair.
  const crew = (k, title) => {
    const g = entries.filter(([, l]) => kind(l) === k).sort((a, b) => slotNum(a[1]) - slotNum(b[1]))
    if (!g.length && k === 'mid') return null
    const groups = []
    for (const [n, l] of g) {
      const lunch = info(types, l).lunch || ''
      if (!groups.length || groups[groups.length - 1].lunch !== lunch) groups.push({ lunch, people: [] })
      groups[groups.length - 1].people.push([n, l])
    }
    return (
      <div className="card">
        <h3>{title} <span className="muted small">· {g.length}</span></h3>
        {g.length ? groups.map((grp) => (
          <div key={grp.lunch + grp.people[0][0]} className="lgroup">
            <div className="lunchlbl">{grp.lunch ? `Lunch ${clock(grp.lunch)}` : 'No lunch set'}</div>
            <ul className="crew">
              {grp.people.map(([n, l]) => (
                <li key={n} className={`${n === me.name ? 'me' : ''}${evLead[n] ? ' evlead' : ''}`}>
                  <span className="av" aria-hidden="true">{n.slice(0, 1)}</span>
                  <span className="nm">{n}{leadOf(types, l) && <span className="lead">{leadOf(types, l)}</span>}{evLead[n] && <span className="evlead-tag">Leads {evLead[n].join(', ')}</span>}</span>
                  <span className={`chip k-${k}${isRequested(reqOff, d.date, n, l) ? ' reqd' : ''}`} title={isRequested(reqOff, d.date, n, l) ? 'From a request' : undefined}>{code(l)}</span>
                </li>
              ))}
            </ul>
          </div>
        )) : <p className="muted">Nobody</p>}
      </div>
    )
  }
  const off = entries.filter(([, l]) => !working(l)).map(([n]) => n)
  const times = ['open', 'mid', 'close'].map((k) => {
    const t = types.find((x) => x.kind === k)
    return t && entries.some(([, l]) => kind(l) === k) ? `${KIND_NAME[k]}s ${clock(t.start_time)}–${clock(t.end_time)}` : null
  }).filter(Boolean)

  return (
    <>
      {head}
      {iss.length > 0 && (
        <div className={isManager ? 'warn' : 'note'}>
          {iss.map((i, k) => (
            <div key={k}>{isManager ? '⚠ ' : ''}{i.msg}
              {i.t === 'open' && amOff && me.on_schedule && d.date >= T &&
                <> <button className="btn sm" type="button" onClick={() => ctx.openRequest('pickup', d.date, i.slot)}>I'll take it</button></>}
            </div>
          ))}
        </div>
      )}
      <p className="muted small" style={{ textAlign: 'center', margin: '10px 0 0' }}>{times.join(' · ')}</p>
      <div className="cols">{crew('open', 'Openers')}{crew('mid', 'Mids')}{crew('close', 'Closers')}</div>
      <Stations d={d} types={types} me={me} />
      <p className="muted small" style={{ marginTop: 14 }}>Off: {off.length ? off.join(', ') : 'nobody'}</p>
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
