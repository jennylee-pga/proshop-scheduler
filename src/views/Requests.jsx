import { useState } from 'react'
import { supabase, must } from '../supabase.js'
import { fmt, todayIso, working } from '../lib/schedule.js'
import { weeklyItems } from '../lib/rules.js'

export default function Requests({ ctx }) {
  const { isManager, me } = ctx
  // Managers see everyone's requests. Staff only see requests they sent or that name them (a swap).
  const reqs = isManager ? ctx.reqs : ctx.reqs.filter((r) => r.from_staff === me.name || r.to_staff === me.name)
  const pend = reqs.filter((r) => r.status === 'pending')
  const done = reqs.filter((r) => r.status !== 'pending').slice(0, 30)

  return (
    <>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <h2>Swaps &amp; time off</h2>
        {me.on_schedule
          ? <button className="btn pri" type="button" onClick={() => ctx.openRequest('swap')}>New request</button>
          : !isManager && <button className="btn" type="button" onClick={() => ctx.go('mine')}>Pick your name to send a request</button>}
      </div>
      <p className="muted">{isManager ? 'Approving a request updates the schedule for everyone right away.' : 'A manager approves requests. Once approved, the schedule updates on its own. To cancel one, ask a manager.'}</p>
      {!isManager && me.on_schedule ? <MyRequests ctx={ctx} reqs={reqs} /> : (
        <div className="card">
          <h3>Waiting ({pend.length})</h3>
          {pend.length ? pend.map((r) => <Row key={r.id} r={r} ctx={ctx} waiting />) : <p className="muted">Nothing waiting.</p>}
        </div>
      )}
      {isManager && <ScheduleRequests ctx={ctx} />}
      {isManager && <WeeklyRequests ctx={ctx} />}
      {isManager && done.length > 0 && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>Recent decisions</h3>
          {done.map((r) => <Row key={r.id} r={r} ctx={ctx} />)}
        </div>
      )}
    </>
  )
}

function describe(r, ctx) {
  const d = ctx.days.find((x) => x.date === r.date)
  const sh = d?.shifts || {}
  const when = fmt(r.date)
  if (r.type === 'swap') {
    return <><b>{r.from_staff}</b> ({sh[r.from_staff] || '?'}) ⇄ <b>{r.to_staff}</b> ({working(sh[r.to_staff]) ? sh[r.to_staff] : 'Off'}) on {when}</>
  }
  if (r.type === 'timeoff') return <><b>{r.from_staff}</b> asks for {when} off ({sh[r.from_staff] || 'shift'})</>
  return <><b>{r.from_staff}</b> wants to pick up {r.slot} on {when}</>
}

function Row({ r, ctx, waiting }) {
  const [busy, setBusy] = useState(false)
  async function decide(ok) {
    setBusy(true)
    try {
      await must(supabase.rpc('decide_request', { p_id: r.id, p_approve: ok }))
      ctx.toast(ok ? (r.type === 'timeoff' ? 'Approved. The shift is now listed as needing cover.' : 'Approved and schedule updated') : 'Request denied')
      ctx.reload()
    } catch (e) { ctx.toast(e.message); setBusy(false) }
  }
  return (
    <div className="req">
      <div>
        {describe(r, ctx)}
        {r.note && <div className="muted small">“{r.note}”</div>}
        {!waiting && r.decided_by && <div className="muted small">{r.status} by {r.decided_by}</div>}
      </div>
      <div className="row-flex">
        {waiting && ctx.isManager ? <>
          <button className="btn sm pri" type="button" disabled={busy} onClick={() => decide(true)}>Approve</button>
          <button className="btn sm" type="button" disabled={busy} onClick={() => decide(false)}>Deny</button>
        </> : <span className={`st ${r.status}`}>{r.status}</span>}
      </div>
    </div>
  )
}

// Requests a manager enters for future schedules. Fill draft follows them; only managers see this list.
function ScheduleRequests({ ctx }) {
  const T = todayIso()
  const [busy, setBusy] = useState('')
  const list = (ctx.dayReqs || []).filter((r) => r.end_date >= T)
  const what = { off: 'Off', open: 'Opens only', close: 'Closes only' }
  const when = (r) => (r.start_date === r.end_date ? fmt(r.start_date) : `${fmt(r.start_date)} – ${fmt(r.end_date)}`)
  async function remove(r) {
    setBusy(r.id)
    try { await must(supabase.from('day_requests').delete().eq('id', r.id)); ctx.toast('Request removed'); ctx.reload() }
    catch (e) { ctx.toast(e.message) } finally { setBusy('') }
  }
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>Requests for upcoming schedules ({list.length})</h3>
        <button className="btn sm pri" type="button" onClick={ctx.openDayReq}>Add request</button>
      </div>
      <p className="muted small">Days off and open/close requests staff give you ahead of time, even for months you haven't made yet. Fill draft follows them, and the grid flags any shift that goes against one. Only managers see this list.</p>
      {list.length ? list.map((r) => (
        <div className="req" key={r.id}>
          <div>
            <b>{r.staff_name}</b> · <span className={`st ${r.kind === 'off' ? 'pending' : 'approved'}`}>{what[r.kind]}</span> · {when(r)}
            {r.note && <div className="muted small">“{r.note}”</div>}
          </div>
          <button className="btn sm ghost" type="button" disabled={busy === r.id} onClick={() => remove(r)}>Remove</button>
        </div>
      )) : <p className="muted">No requests yet.</p>}
    </div>
  )
}

// Standing requests that repeat every week (days off, opens/closes on certain weekdays, always works).
// They live on each person's scheduling rules; this lists them in one place so they're easy to remove.
function WeeklyRequests({ ctx }) {
  const [busy, setBusy] = useState('')
  const people = ctx.allStaff.filter((p) => p.active && p.on_schedule)
  const rows = people.flatMap((p) => weeklyItems(p).map((it) => ({ ...it, p })))
  async function remove(it) {
    const id = it.p.name + it.key
    setBusy(id)
    try { await must(supabase.from('staff').update(it.patch).eq('id', it.p.id)); ctx.toast(`Removed: ${it.p.name}, ${it.text.toLowerCase()}`); ctx.reload() }
    catch (e) { ctx.toast(e.message) } finally { setBusy('') }
  }
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>Every week ({rows.length})</h3>
        <button className="btn sm" type="button" onClick={ctx.openDayReq}>Add weekly request</button>
      </div>
      <p className="muted small">Requests that repeat every week with no end date. In the Add request form, choose <b>Every week</b>. Fill draft follows them every month.</p>
      {rows.length ? rows.map((it) => (
        <div className="req" key={it.p.name + it.key}>
          <div><b>{it.p.name}</b> · {it.text}</div>
          <button className="btn sm ghost" type="button" disabled={busy === it.p.name + it.key} onClick={() => remove(it)}>Remove</button>
        </div>
      )) : <p className="muted">No weekly requests yet.</p>}
    </div>
  )
}

// Staff view: every request for this person in one list, newest dates first among upcoming ones.
// Includes what they sent in the app (swap / day off, any status) and what a manager entered for them
// ahead of time (days off, opens only, closes only; read from day_request_marks, no notes).
function MyRequests({ ctx, reqs }) {
  const { me } = ctx
  const T = todayIso()
  const what = { off: 'Day off', open: 'Opens only', close: 'Closes only' }
  const when = (r) => (r.start_date === r.end_date ? fmt(r.start_date) : `${fmt(r.start_date)} – ${fmt(r.end_date)}`)
  const ahead = (ctx.dayReqs || []).filter((r) => r.staff_name === me.name && r.end_date >= T)
    .map((r) => ({ key: 'd' + r.id, date: r.start_date, node: <><b>{r.kind === 'off' && r.start_date !== r.end_date ? 'Days off' : what[r.kind] || r.kind}</b> · {when(r)}</>, sub: 'Entered by a manager', status: 'approved' }))
  // Same wording as above: "Day off · Fri Jan 15", "Swap with Tim · Sat Jan 9" (or "Swap with Nate" when someone else asked).
  const text = (r) => r.type === 'timeoff' ? <><b>Day off</b> · {fmt(r.date)}</>
    : r.type === 'swap' ? <><b>Swap with {r.from_staff === me.name ? r.to_staff : r.from_staff}</b> · {fmt(r.date)}</>
    : <><b>Pick up {r.slot}</b> · {fmt(r.date)}</>
  // Weekly requests a manager set up for them (e.g. off every Thursday, opens every Monday).
  const mark = (ctx.weeklyMarks || []).find((x) => x.name === me.name)
  const weekly = (mark ? weeklyItems(mark) : []).filter((it) => /^(off|day)/.test(it.key))
    .map((it) => ({ key: 'w' + it.key, date: '', node: <b>{it.text}</b>, sub: 'Every week · entered by a manager', status: 'approved' }))
  const sent = reqs.map((r) => ({ key: 'r' + r.id, date: r.date, node: text(r),
    sub: [r.type === 'swap' && r.to_staff === me.name && `${r.from_staff} asked`, r.note && `“${r.note}”`, r.decided_by && r.status !== 'pending' && `${r.status === 'approved' ? 'Approved' : 'Denied'} by ${r.decided_by}`].filter(Boolean).join(' · '),
    status: r.status }))
  const all = [...weekly, ...[...ahead, ...sent].sort((a, b) => (a.date < T) - (b.date < T) || (a.date < T ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)))]
  const label = { pending: 'waiting', approved: 'approved', denied: 'denied' }
  return (
    <div className="card">
      <h3>{me.name}'s requests ({all.length})</h3>
      {all.length ? all.map((x) => (
        <div className="req" key={x.key} style={x.date && x.date < T ? { opacity: 0.6 } : undefined}>
          <div>
            {x.node}
            {x.sub && <div className="muted small">{x.sub}</div>}
          </div>
          <span className={`st ${x.status}`}>{label[x.status] || x.status}</span>
        </div>
      )) : <p className="muted">No requests yet. Tap New request to ask for a day off or a swap.</p>}
    </div>
  )
}
