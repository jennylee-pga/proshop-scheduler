import { useState } from 'react'
import { supabase, must } from '../supabase.js'
import { fmt, working } from '../lib/schedule.js'

export default function Requests({ ctx }) {
  const { reqs, isManager, me } = ctx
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
      <div className="card">
        <h3>Waiting ({pend.length})</h3>
        {pend.length ? pend.map((r) => <Row key={r.id} r={r} ctx={ctx} waiting />) : <p className="muted">Nothing waiting.</p>}
      </div>
      {done.length > 0 && (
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
