import { useEffect, useMemo, useState } from 'react'
import { configured, supabase } from './supabase.js'
import { useSchedule } from './lib/useSchedule.js'
import { monthName, todayIso, typesFor } from './lib/schedule.js'
import Login from './views/Login.jsx'
import MyShifts from './views/MyShifts.jsx'
import DayView from './views/DayView.jsx'
import MonthGrid from './views/MonthGrid.jsx'
import Requests from './views/Requests.jsx'
import { DEFAULT_BUSY_ORDER, DEFAULT_RULE_ORDER, RULE_NAMES, pairsFrom, slotOrderFrom } from './lib/rules.js'
import { RequestDialog, CellDialog, DayDialog, StaffDialog, FillDialog, DayRequestDialog, PairDialog, MixDialog } from './views/Dialogs.jsx'

const VIEWS = ['mine', 'day', 'month', 'requests']
const NOBODY = { id: null, name: '', role: 'staff', on_schedule: false }

// Staff don't sign in. They pick their name once and it's remembered on this device.
const PICK_KEY = 'proshop-me'
function readPick() { try { return localStorage.getItem(PICK_KEY) || '' } catch { return '' } }
function writePick(v) { try { if (v) localStorage.setItem(PICK_KEY, v); else localStorage.removeItem(PICK_KEY) } catch { /* private mode */ } }

function useHash() {
  const read = () => { const v = window.location.hash.slice(1); return VIEWS.includes(v) ? v : 'mine' }
  const [view, setView] = useState(read)
  useEffect(() => {
    const f = () => setView(read())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  const go = (v) => { window.location.hash = v; setView(v) }
  return [view, go]
}

export default function App() {
  if (!configured) {
    return (
      <main className="center">
        <div className="card narrow">
          <h2>Almost there</h2>
          <p>This app needs its Supabase connection. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> as environment variables (in a <code>.env</code> file locally, or in Netlify's site settings), then rebuild.</p>
        </div>
      </main>
    )
  }
  return <Authed />
}

function Authed() {
  const [session, setSession] = useState(undefined)
  const [signingIn, setSigningIn] = useState(false)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); if (s) setSigningIn(false) })
    return () => data.subscription.unsubscribe()
  }, [])
  if (session === undefined) return <main className="center"><p className="muted">Loading…</p></main>
  if (signingIn && !session) return <Login onBack={() => setSigningIn(false)} />
  return <Schedule key={session?.user.email || 'public'} email={session?.user.email || null} onSignIn={() => setSigningIn(true)} />
}

function Schedule({ email, onSignIn }) {
  const data = useSchedule(email)
  const [view, go] = useHash()
  const [picked, setPicked] = useState(readPick)
  const pick = (n) => { writePick(n); setPicked(n) }
  const [cur, setCur] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [toastMsg, setToastMsg] = useState('')

  useEffect(() => {
    if (!toastMsg) return
    const t = setTimeout(() => setToastMsg(''), 3200)
    return () => clearTimeout(t)
  }, [toastMsg])

  const days = data.days || []
  useEffect(() => {
    if (!days.length) return
    if (!cur || !days.some((d) => d.date === cur)) {
      const t = todayIso()
      setCur(days.some((d) => d.date === t) ? t : (days.find((d) => d.date >= t) || days[0]).date)
    }
  }, [days, cur])

  const managerRow = email
    ? data.staff.find((s) => s.active && s.role === 'manager' && (s.email || '').toLowerCase() === email.toLowerCase()) || null
    : null
  const pickedRow = data.staff.find((s) => s.active && s.on_schedule && s.name === picked) || null
  const me = managerRow || pickedRow || NOBODY

  const ctx = useMemo(() => ({
    me,
    isManager: !!managerRow,
    signedIn: !!email,
    pick,
    staff: data.staff.filter((s) => s.active),
    allStaff: data.staff,
    gridStaff: data.staff.filter((s) => s.active && s.on_schedule).map((s) => s.name),
    types: typesFor(data.types, data.timeChanges, data.month), // this month's shift times
    baseTypes: data.types, // original times (shift_types), before any month's changes
    timeChanges: data.timeChanges, // rows from shift_times, or null before shift-times.sql is run
    months: data.months,
    month: data.month,
    days,
    edgeDays: data.edgeDays || [], // neighbouring month's days in this month's first/last week (read only)
    reqs: data.reqs,
    dayReqs: data.dayReqs,
    weeklyMarks: data.weeklyMarks || [], // staff view: weekly requests per person (from staff_weekly_marks)
    pairRules: data.pairRules, // raw rows, or null before pairs.sql is run
    pairs: pairsFrom(data.pairRules),
    settings: data.settings, // null before schema.sql adds the settings table
    busyOrder: Array.isArray(data.settings?.busy_order) && data.settings.busy_order.length === 7 ? data.settings.busy_order : DEFAULT_BUSY_ORDER,
    ruleOrder: Array.isArray(data.settings?.rule_order) && DEFAULT_RULE_ORDER.every((k) => data.settings.rule_order.includes(k)) && data.settings.rule_order.every((k) => RULE_NAMES[k])
      ? data.settings.rule_order : DEFAULT_RULE_ORDER,
    slotOrder: slotOrderFrom(data.settings?.slot_order), // Fill dialog > Which shifts to fill first
    cur, setCur,
    go,
    toast: setToastMsg,
    reload: data.reload,
    setMonth: data.setMonth,
    published: data.published[data.month] !== false,
    openRequest: (type, date, slot) => setDialog({ kind: 'request', type, date, slot }),
    openCell: (date, name) => setDialog({ kind: 'cell', date, name }),
    openDay: (date) => setDialog({ kind: 'day', date }),
    openStaff: (person) => setDialog({ kind: 'staff', person }),
    openFill: () => setDialog({ kind: 'fill' }),
    openDayReq: () => setDialog({ kind: 'dayreq' }),
    openPair: () => setDialog({ kind: 'pair' }),
    openMix: () => setDialog({ kind: 'mix' }),
  }), [data, days, cur, go, me, managerRow, email])

  if (data.loading) return <main className="center"><p className="muted">Loading the schedule…</p></main>
  if (data.error && !data.staff.length) {
    return <main className="center"><div className="card narrow"><h2>Couldn't load the schedule</h2><p className="muted">{data.error}</p><button className="btn" onClick={data.reload}>Try again</button></div></main>
  }
  if (email && !managerRow) {
    return (
      <main className="center">
        <div className="card narrow">
          <h2>This account isn't a manager</h2>
          <p><b>{email}</b> isn't set up as a manager on the staff list, so it can't make changes. Staff don't need to sign in to see the schedule.</p>
          <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </main>
    )
  }

  // Waiting requests on the Requests tab badge: all of them for managers, only your own for staff.
  const pending = data.reqs.filter((r) => r.status === 'pending' && (managerRow || r.from_staff === picked || r.to_staff === picked)).length
  const View = { mine: MyShifts, day: DayView, month: MonthGrid, requests: Requests }[view]
  const close = () => setDialog(null)

  return (
    <>
      <header className="top">
        <div className="bar">
          <div className="brand">
            <div>
              <h1>Pro Shop Schedule</h1>
              <p>{monthName(data.month)}{ctx.isManager ? ' · Manager' : ''}</p>
            </div>
          </div>
          {(data.months.length > 1 || (ctx.isManager && data.months.length > 0)) && (
            <select className="msel" aria-label="Month" value={data.month || ''} onChange={(e) => data.setMonth(e.target.value)}>
              {data.months.map((m) => <option key={m} value={m}>{monthName(m)}{data.published[m] ? '' : ' (draft)'}</option>)}
            </select>
          )}
          {email ? (
            <button className="who" type="button" onClick={() => supabase.auth.signOut()} title="Sign out">
              {me.name} · Sign out
            </button>
          ) : (
            <button className="who" type="button" onClick={onSignIn}>Manager sign in</button>
          )}
        </div>
        <nav className="tabs" aria-label="Views">
          {[['mine', 'My shifts'], ['day', 'Day'], ['month', 'Month'], ['requests', 'Requests']].map(([v, label]) => (
            <a key={v} href={`#${v}`} className={view === v ? 'on' : ''} onClick={(e) => { e.preventDefault(); go(v) }}>
              {label}{v === 'requests' && pending > 0 && <span className="badge">{pending}</span>}
            </a>
          ))}
        </nav>
      </header>
      {/* The Month grid uses the full width of the window so every column fits without scrolling sideways. */}
      <main className={view === 'month' ? 'wide' : undefined}>
        {data.days === null ? <p className="muted">Loading {monthName(data.month)}…</p> : <View ctx={ctx} />}
      </main>
      {dialog?.kind === 'request' && <RequestDialog ctx={ctx} {...dialog} onClose={close} />}
      {dialog?.kind === 'cell' && <CellDialog ctx={ctx} {...dialog} onClose={close} />}
      {dialog?.kind === 'day' && <DayDialog ctx={ctx} {...dialog} onClose={close} />}
      {dialog?.kind === 'staff' && <StaffDialog ctx={ctx} {...dialog} onClose={close} />}
      {dialog?.kind === 'fill' && <FillDialog ctx={ctx} onClose={close} />}
      {dialog?.kind === 'dayreq' && <DayRequestDialog ctx={ctx} onClose={close} />}
      {dialog?.kind === 'pair' && <PairDialog ctx={ctx} onClose={close} />}
      {dialog?.kind === 'mix' && <MixDialog ctx={ctx} onClose={close} />}
      <div className={`toast${toastMsg ? ' show' : ''}`} role="status" aria-live="polite">{toastMsg}</div>
    </>
  )
}
