import Chip from '../components/Chip.jsx'
import { DOW, code, leadOf, copyText, downloadFile, fmt, hasShifts, hours, icsText, info, issues, monthName, pd, slotNum, span, stationOf, stationText, todayIso, working } from '../lib/schedule.js'

export default function MyShifts({ ctx }) {
  const { me, days, types, month } = ctx
  const T = todayIso()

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
  const offs = all.filter((x) => !working(x.l) && !x.d.closed && hasShifts(x.d)).length
  const pickups = days.filter((d) => d.date >= T && (d.unfilled || []).length && !working((d.shifts || {})[me.name]))
  const mine = days.flatMap((d) => issues(d).filter((i) => (i.who || []).includes(me.name)).map((i) => ({ d, i })))

  async function copy() {
    try { await navigator.clipboard.writeText(copyText(days, types, me.name)); ctx.toast('Copied. Paste it anywhere.') }
    catch { ctx.toast("Couldn't copy on this device") }
  }

  return (
    <>
      {!ctx.signedIn && (
        <p className="muted small" style={{ marginTop: 0 }}>
          Showing shifts for <b>{me.name}</b> · <button type="button" className="linkish" onClick={() => ctx.pick('')}>Not you?</button>
        </p>
      )}
      {next ? <Hero ctx={ctx} next={next} ahead={ahead.length} totalHours={totalHours} offs={offs} onCopy={copy} /> : (
        <section className="card" style={{ marginBottom: 20 }}>
          <h2>No more shifts for you in {monthName(month)}</h2>
          <p className="muted">Enjoy the time off, {me.name}.</p>
        </section>
      )}

      {mine.length > 0 && (
        <div className="warn">
          Heads up: your schedule has {mine.length === 1 ? 'a conflict' : 'conflicts'} your manager needs to fix.
          <ul>{mine.map((x, k) => <li key={k}>{fmt(x.d.date)}: {x.i.msg}</li>)}</ul>
        </div>
      )}

      {pickups.length > 0 && (
        <div className="card" style={{ marginBottom: 18 }}>
          <h3>Open shifts you could pick up</h3>
          {pickups.flatMap((d) => (d.unfilled || []).map((u) => (
            <div className="req" key={d.date + u}>
              <div><b>{fmt(d.date, true)}</b> · <Chip label={u} /> <span className="muted">{span(types, u)}</span></div>
              <button className="btn sm pri" type="button" onClick={() => ctx.openRequest('pickup', d.date, u)}>Pick up</button>
            </div>
          )))}
        </div>
      )}

      <h3 style={{ marginTop: 8 }}>{me.name}'s {monthName(month)}</h3>
      <ul className="list">
        {all.map(({ d, l }) => {
          const dd = pd(d.date), past = d.date < T, i = info(types, l)
          let what
          if (d.closed) what = <b>{d.banner || 'Closed'}</b>
          else if (!hasShifts(d)) what = <b>{d.banner || 'No shifts posted'}</b>
          else if (working(l)) {
            const st = stationText(stationOf(types, d, l))
            what = <><Chip label={l} /> <span className="t">{i.start} – {i.end}</span>{i.lunch && <span className="muted t"> · lunch {i.lunch}</span>}{st && <div className="station">{st}</div>}</>
          }
          else what = <span className="k-off">Day off</span>
          return (
            <li key={d.date} className={`li${past ? ' past' : ''}${d.date === T ? ' today' : ''}`}>
              <div className="dt"><b>{dd.getDate()}</b><span>{DOW[dd.getDay()]}</span></div>
              <div className="what">
                {what}
                {(d.events || []).length > 0 && <div>{d.events.map((e) => <span className="ev" key={e}>{e}</span>)}</div>}
              </div>
              <div className="acts">
                {!past && working(l) && <>
                  <button className="btn sm ghost" type="button" onClick={() => ctx.openRequest('swap', d.date)}>Swap</button>
                  <button className="btn sm ghost" type="button" onClick={() => ctx.openRequest('timeoff', d.date)}>Ask off</button>
                </>}
              </div>
            </li>
          )
        })}
      </ul>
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

function Hero({ ctx, next, ahead, totalHours, offs, onCopy }) {
  const { me, types, days, month } = ctx
  const d = next.d, i = info(types, next.l)
  const crew = Object.entries(d.shifts || {}).filter(([n, l]) => n !== me.name && working(l)).sort((a, b) => slotNum(a[1]) - slotNum(b[1]))
  return (
    <section className="hero">
      <div className="next">
        <div className="lbl">{d.date === todayIso() ? 'You work today' : 'Your next shift'}</div>
        <div className="big">{fmt(d.date, true)}</div>
        <div className="row-flex">
          <span className="slot">{next.l}</span>
          <span className="cond hero-time">{i.start} – {i.end}</span>
        </div>
        {(() => { const s = stationOf(types, d, next.l); return s.am ? <p style={{ margin: '10px 0 0' }}><b>{s.am}</b>{s.pm && s.pm !== s.am ? <> until lunch, then <b>{s.pm}</b></> : null}</p> : null })()}
        {leadOf(types, next.l) && <p style={{ margin: '10px 0 0' }}>You run the <b>{leadOf(types, next.l).toLowerCase()}</b></p>}
        <p style={{ margin: '6px 0 0' }}>
          {i.lunch ? <>Lunch at <b>{i.lunch}</b></> : 'No lunch slot assigned'}
          {(d.events || []).length > 0 && ` · ${d.events.join(', ')}`}
        </p>
        <p className="crew-line">Working with {crew.length ? crew.map(([n, l]) => `${n} (${code(l)})`).join(', ') : 'nobody else'}</p>
      </div>
      <div className="stats">
        <div className="stat"><b>{ahead}</b><span>shifts left in {monthName(month).split(' ')[0]}</span></div>
        <div className="stat"><b>{totalHours}</b><span>hours scheduled</span></div>
        <div className="stat"><b>{offs}</b><span>days off</span></div>
        <div className="row-flex" style={{ gridColumn: '1/-1' }}>
          <button className="btn" type="button" onClick={() => downloadFile(`${me.name}-shifts-${month}.ics`, icsText(days, types, me.name), 'text/calendar')}>Add to my calendar</button>
          <button className="btn" type="button" onClick={onCopy}>Copy my shifts</button>
        </div>
      </div>
    </section>
  )
}
