import { Fragment, useState } from 'react'
import Chip from '../components/Chip.jsx'
import { DOW, MON, iso, clock, code, copyText, downloadFile, fmt, hasShifts, hours, icsText, info, issues, kind, leadOf, monthName, pd, short, span, stationOf, stationText, todayIso, working, eventLeads, eventsText } from '../lib/schedule.js'
import { approvedOff, isRequested, weekKey } from '../lib/rules.js'

// "9:00 AM" -> "9:00am", like the times in the rest of the list.
const ampm = (t) => String(t || '').replace(/\s*(AM|PM)/i, (m, x) => x.toLowerCase())
// "14 DEC – 20 DEC" for the Monday-to-Sunday week starting on monday (an ISO date).
function weekLabel(monday) {
  const a = pd(monday), b = pd(monday)
  b.setDate(b.getDate() + 6)
  const f = (x) => `${x.getDate()} ${MON[x.getMonth()].slice(0, 3).toUpperCase()}`
  return `${f(a)} – ${f(b)}`
}

// What staff open most: when do I work next, and when's my lunch. Everything else is secondary.
export default function MyShifts({ ctx }) {
  const { me, days, types, month } = ctx
  const T = todayIso()
  const [showPast, setShowPast] = useState(false)

  if (!me.name) return <PickName ctx={ctx} />

  if (!me.on_schedule) {
    return (
      <div className="card">
        <h2>Hi {me.name}</h2>
        <p className="muted">You're set up as a manager who isn't on the shift grid. Use <b>Day</b> to see who's working and <b>Month</b> to edit the schedule.</p>
      </div>
    )
  }

  const all = days.map((d) => ({ d, l: (d.shifts || {})[me.name] || '' }))
  const work = all.filter((x) => working(x.l))
  const ahead = work.filter((x) => x.d.date >= T)
  const next = ahead[0]
  const totalHours = Math.round(work.reduce((a, x) => a + hours(types, x.l), 0))
  const pickups = days.filter((d) => d.date >= T && (d.unfilled || []).length && !working((d.shifts || {})[me.name]))
  const mine = days.flatMap((d) => issues(d).filter((i) => (i.who || []).includes(me.name)).map((i) => ({ d, i })))
  const past = all.filter((x) => x.d.date < T)
  const shown = showPast ? all : all.filter((x) => x.d.date >= T)
  const off = approvedOff(ctx.reqs, ctx.dayReqs)

  async function copy() {
    try { await navigator.clipboard.writeText(copyText(days, types, me.name)); ctx.toast('Copied. Paste it anywhere.') }
    catch { ctx.toast("Couldn't copy on this device") }
  }

  return (
    <>
      {!ctx.signedIn && (
        <p className="muted small" style={{ marginTop: 0 }}>
          Shifts for <b>{me.name}</b> · <button type="button" className="linkish" onClick={() => ctx.pick('')}>Not you?</button>
        </p>
      )}

      {next ? <Next ctx={ctx} next={next} /> : (
        <section className="next">
          <div className="when">No more shifts in {monthName(month).split(' ')[0]}</div>
          <p className="muted" style={{ margin: '4px 0 0' }}>Enjoy the time off, {me.name}.</p>
        </section>
      )}

      <div className="summary">
        <span className="muted">{ahead.length} shift{ahead.length === 1 ? '' : 's'} left in {monthName(month).split(' ')[0]} · {totalHours} hrs</span>
        <div className="row-flex">
          <button className="btn sm" type="button" onClick={() => downloadFile(`${me.name}-shifts-${month}.ics`, icsText(days, types, me.name), 'text/calendar')}>Add to calendar</button>
          <details className="more">
            <summary className="btn sm ghost">More</summary>
            <div className="menu">
              <button type="button" onClick={copy}>Copy my shifts</button>
              <button type="button" onClick={() => ctx.openRequest('swap')}>Ask for a swap</button>
              <button type="button" onClick={() => ctx.openRequest('timeoff')}>Ask for a day off</button>
            </div>
          </details>
        </div>
      </div>

      {/* Conflicts are for managers to fix, so only signed-in managers see them. */}
      {ctx.isManager && mine.length > 0 && (
        <div className="warn">
          Heads up: your schedule has {mine.length === 1 ? 'a conflict' : 'conflicts'} to fix.
          <ul>{mine.map((x, k) => <li key={k}>{fmt(x.d.date)}: {x.i.msg}</li>)}</ul>
        </div>
      )}

      {pickups.length > 0 && (
        <div className="note">
          <b>Open shifts you could pick up</b>
          {pickups.flatMap((d) => (d.unfilled || []).map((u) => (
            <div className="req" key={d.date + u}>
              <div>{fmt(d.date)} · <Chip label={code(u)} k={kind(u)} /> <span className="muted">{clock(info(types, u).start)}–{clock(info(types, u).end)}</span></div>
              <button className="btn sm pri" type="button" onClick={() => ctx.openRequest('pickup', d.date, u)}>Pick up</button>
            </div>
          )))}
        </div>
      )}

      <div className="sched">
        {past.length > 0 && (
          <button type="button" className="sched-more" onClick={() => setShowPast((v) => !v)}>
            {showPast ? 'Hide earlier days' : `Show earlier days (${past.length})`}
          </button>
        )}
        {shown.map(({ d, l }, k) => {
          const dd = pd(d.date), i = info(types, l)
          const wk = weekKey(d.date)
          const band = k === 0 || wk !== weekKey(shown[k - 1].d.date)
          const ev = eventsText(d)
          const myLead = (eventLeads(d)[me.name] || []).join(', ')
          const isOff = d.closed || !hasShifts(d) || !working(l)
          const txt = d.closed ? (d.banner || 'Closed') : !hasShifts(d) ? (d.banner || 'No shifts posted') : 'Off'
          const req = isRequested(off, d.date, me.name, l)
          const lead = !isOff && leadOf(types, l)
          const st = !isOff && stationText(stationOf(types, d, l))
          const sub = [!isOff && i.lunch && `Lunch ${ampm(i.lunch)}`, lead && lead, st, ev].filter(Boolean).join(' · ')
          return (
            <Fragment key={d.date}>
              {band && <div className="wkband">{weekLabel(wk)}</div>}
              <div className={`srow${isOff ? ' off' : ''}${d.date === T ? ' today' : ''}${d.date < T ? ' past' : ''}${k % 2 ? ' alt' : ''}`}>
                <div className="dblock"><span>{DOW[dd.getDay()].toUpperCase()}</span><b>{dd.getDate()}</b><span>{MON[dd.getMonth()].slice(0, 3).toUpperCase()}</span></div>
                <div className="sbody">
                  <div className="stitle">{isOff ? (req && txt === 'Off' ? <span className="reqoff" title="From a request">Off</span> : txt) : <Chip label={l} k={kind(l)} req={req} />}</div>
                  {myLead && <div className="ssub"><span className="evlead-tag">You lead {myLead}</span></div>}
                  {sub && <div className="ssub">{sub}</div>}
                </div>
                {!isOff && <div className="stime"><span>{ampm(i.start)}</span><span>{ampm(i.end)}</span></div>}
              </div>
            </Fragment>
          )
        })}
      </div>
    </>
  )
}

function PickName({ ctx }) {
  return (
    <div className="card">
      <h2>Who are you?</h2>
      <p className="muted">Tap your name to see your shifts. This phone will remember it, so you only do this once.</p>
      <div className="row-flex">
        {ctx.gridStaff.map((n) => (
          <button key={n} type="button" className="btn" onClick={() => ctx.pick(n)}>{n}</button>
        ))}
      </div>
    </div>
  )
}

// The one line that matters: when, which shift, hours and lunch.
function Next({ ctx, next }) {
  const { types } = ctx
  const d = next.d, i = info(types, next.l), T = todayIso()
  const tmr = (() => { const x = pd(T); x.setDate(x.getDate() + 1); return x })()
  const isTmr = pd(d.date).getTime() === tmr.getTime()
  const when = d.date === T ? 'Today' : isTmr ? 'Tomorrow' : fmt(d.date)
  const lead = leadOf(types, next.l)
  const st = stationOf(types, d, next.l)
  return (
    <section className="next">
      <div className="when">{when}</div>
      <div className="line">
        <span className={`slot k-${kind(next.l)}`}>{next.l}</span>
        <span>{i.start} – {i.end}</span>
        {i.lunch && <span className="lunch">Lunch {i.lunch}</span>}
      </div>
      {lead && <p className="sub">You run the {lead.toLowerCase()}</p>}
      {st.am && <p className="sub">{st.am}{st.pm && st.pm !== st.am ? ` until lunch, then ${st.pm}` : ''}</p>}
      {(eventLeads(d)[ctx.me.name] || []).length > 0 && <p className="sub"><span className="evlead-tag">You lead {eventLeads(d)[ctx.me.name].join(', ')}</span></p>}
      {(d.events || []).length > 0 && <p className="sub muted">{eventsText(d)}</p>}
      <button type="button" className="linkish small" style={{ marginTop: 10 }} onClick={() => { ctx.setCur(d.date); ctx.go('day') }}>See who's working →</button>
    </section>
  )
}
