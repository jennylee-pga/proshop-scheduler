import { Fragment, useEffect, useState } from 'react'
import { supabase, must } from '../supabase.js'
import { DOW, byDay, clock, eventLeads, eventsText, typesFor, timesSource, code, downloadFile, fmt, monthIcsText, stationOf, hasShifts, info, issues, kind, monthName, pd, short, todayIso, working } from '../lib/schedule.js'
import { downloadExcel } from '../lib/excel.js'
import { RULE_NAMES, MAX_DAYS_PER_WEEK, weekMixIssues, weekKey, isRequested, noMidIssues, openWeekIssues, prefPhrases, approvedOff, fairness, ruleBreaks, ruleIssues, ruleTag, weekLimitIssues } from '../lib/rules.js'

export default function MonthGrid({ ctx }) {
  const { days, gridStaff, types, me, isManager, month } = ctx
  const T = todayIso()
  // Staff usually only need their own column; managers always see everyone.
  const canNarrow = !isManager && me.on_schedule && gridStaff.includes(me.name)
  const [justMe, setJustMe] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const cols = canNarrow && justMe ? [me.name] : gridStaff
  if (!days.length) return <><p className="muted">No days in this month yet.</p>{isManager && <ManagerTools ctx={ctx} />}</>

  const byName = Object.fromEntries(ctx.allStaff.map((s) => [s.name, s]))
  const inMonth = (list) => list.flatMap((x) => {
    if (days.some((d) => d.date === x.d.date)) return [x]
    const wk = weekKey(x.d.date), mine = days.filter((d) => weekKey(d.date) === wk)
    return mine.length ? [{ ...x, d: mine[mine.length - 1] }] : []
  })
  const off = approvedOff(ctx.reqs, ctx.dayReqs)
  // Rules and fairness are for whoever builds the schedule, so only managers see them.
  const all = [
    ...days.flatMap((d) => [...issues(d), ...(isManager ? ruleIssues(d, byName, off, types, ctx.pairs) : [])].map((i) => ({ d, i }))),
    // Weekly checks also count the neighbouring month's days in this month's first and last weeks
    // (e.g. Dec 28–31 for January); a problem in such a week is listed on this month's last day of it.
    ...(isManager ? inMonth(weekLimitIssues([...ctx.edgeDays, ...days], gridStaff)) : []),
    ...(isManager ? inMonth(openWeekIssues([...ctx.edgeDays, ...days], gridStaff.map((n) => byName[n]).filter(Boolean))) : []),
    ...(isManager ? inMonth(weekMixIssues([...ctx.edgeDays, ...days], gridStaff.map((n) => byName[n]).filter(Boolean))) : []),
    ...(isManager ? noMidIssues(days) : []),
  ].sort((a, b) => a.d.date.localeCompare(b.d.date))
  // The other month's days in this month's first and last week (e.g. Dec 28–31 on January), shown in
  // gray and read only, so split weeks can be seen whole.
  const prevEdge = ctx.edgeDays.filter((e) => e.date < days[0].date).sort((a, b) => a.date.localeCompare(b.date))
  const nextEdge = ctx.edgeDays.filter((e) => e.date > days[days.length - 1].date).sort((a, b) => a.date.localeCompare(b.date))
  const rows = [...prevEdge.map((e) => ({ ...e, edge: true })), ...days, ...nextEdge.map((e) => ({ ...e, edge: true }))]
  const people = gridStaff.map((n) => byName[n]).filter(Boolean)
  // Week counts include the gray days (a week is a week); the month total counts this month only.
  const fair = isManager ? { ...fairness(rows, people), month: fairness(days, people).month } : null
  const unevenWeeks = fair ? fair.weeks.filter((w) => fair.uneven(w).length) : []
  const unevenMonth = fair ? fair.uneven(fair.month) : []
  const weekEnd = fair ? Object.fromEntries(fair.weeks.map((w) => [w.last, w])) : {}
  const goDay = (date) => { ctx.setCur(date); ctx.go('day') }
  const firstOf = (k) => byDay(types).filter((t) => t.kind === k)
  const legendKinds = [['open', 'O', 'Open'], ['mid', 'M', 'Mid'], ['close', 'C', 'Close']]
    .map(([k, c, name]) => { const ts = firstOf(k); return ts.length ? { k, name, range: `${code(ts[0].label)}–${code(ts[ts.length - 1].label)}`, i: info(types, ts[0].label) } : null })
    .filter(Boolean)

  return (
    <>
      <h2>{monthName(month)}</h2>
      <div className="monthbar">
        {canNarrow ? (
          <div className="seg" role="group" aria-label="Whose shifts to show">
            <button type="button" className={justMe ? 'on' : ''} onClick={() => setJustMe(true)}>Just me</button>
            <button type="button" className={!justMe ? 'on' : ''} onClick={() => setJustMe(false)}>Everyone</button>
          </div>
        ) : <span className="muted small">{isManager ? 'Tap any cell to change a shift.' : 'Tap a date to see that day.'}</span>}
        <details className="more">
          <summary className="btn sm">Download</summary>
          <div className="menu">
            <ExcelButton ctx={ctx} />
            <button type="button" disabled={!ctx.published}
              onClick={() => downloadFile(`Pro Shop Schedule - ${monthName(month)}.ics`, monthIcsText(days, types, gridStaff, month), 'text/calendar')}>
              Calendar file (.ics){ctx.published ? '' : ' · publish first'}
            </button>
          </div>
        </details>
      </div>
      {isManager && <PublishBar ctx={ctx} />}
      {isManager && <Preferences ctx={ctx} />}
      {/* The fix list and red outlines are for managers only. */}
      {!isManager ? null : all.length ? (
        <div className="warn">
          <b>{all.length} thing{all.length > 1 ? 's' : ''} to fix</b>
          <ul>{(showAll ? all : all.slice(0, 5)).map((x, k) => (
            <li key={k}><button type="button" className="linkish" onClick={() => goDay(x.d.date)}>{fmt(x.d.date)}</button>: {x.i.msg}</li>
          ))}</ul>
          {all.length > 5 && <button type="button" className="linkish small" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show fewer' : `Show all ${all.length}`}</button>}
        </div>
      ) : <p className="muted">No double-bookings, rule breaks or uncovered shifts. Nice.</p>}
      {fair && (unevenWeeks.length || unevenMonth.length) ? (
        <div className="note">
          <b>Shift counts aren't even yet.</b>{' '}
          {unevenWeeks.length > 0 && <>Uneven weeks: {unevenWeeks.map((w) => `week of ${fmt(w.key)}`).join(', ')}. </>}
          {unevenMonth.length > 0 && <>For the month, {unevenMonth.join(', ')} {unevenMonth.length > 1 ? 'are' : 'is'} outside {fair.month.lo}–{fair.month.hi}.</>}
          {' '}See the highlighted counts in the grid.
        </div>
      ) : null}

      <div className="legend">
        {legendKinds.map((x) => <span key={x.k}><span className={`chip k-${x.k}`}>{x.range}</span> {clock(x.i.start)}–{clock(x.i.end)}</span>)}
        <span>· = off</span>
        {isManager && <><span className="dup-key">red box</span> = conflict</>}
        {isManager && <><span className="rule-key">amber box</span> = breaks someone's rule <span className="askoff-key">striped</span> = asked for the day off</>}
        <span><span className="reqd-key">black box</span> = from a request</span>
        {(prevEdge.length > 0 || nextEdge.length > 0) && <span><span className="edge-key">gray</span> = other month (read only)</span>}
      </div>
      {types.some((t) => t.lead) && <p className="muted small" style={{ margin: '0 0 8px' }}>{types.filter((t) => t.lead).map((t) => `${code(t.label)} runs the ${t.lead.toLowerCase()}`).join(' · ')}</p>}

      <div className="scroll">
        <table className="g">
          <thead>
            <tr>
              <th className="d">Date</th>
              {cols.map((n) => {
                const tag = isManager ? ruleTag(byName[n]) : ''
                return <th key={n} className={n === me.name ? 'me-col' : ''}>{n}{tag && <small className="rtag">{tag}</small>}</th>
              })}
              <th>Events</th>
              {fair && <th className="dch" title="Opens · Mids · Closes on each day, and for each week">O · M · C</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((d, di) => {
              const dd = pd(d.date), we = dd.getDay() === 0 || dd.getDay() === 6
              const newWeek = di === 0 || weekKey(d.date) !== weekKey(rows[di - 1].date)
              const evLead = d.edge ? {} : eventLeads(d)
              const flagged = new Set(isManager && !d.edge ? issues(d).filter((i) => i.t !== 'open').flatMap((i) => i.who || []) : [])
              const wk = weekEnd[d.date]
              return (
                <Fragment key={d.date}>
                {newWeek && (
                  <tr className="wkgap">
                    <td colSpan={cols.length + 2 + (fair ? 1 : 0)}><span>{weekBand(d.date)}</span></td>
                  </tr>
                )}
                {d.edge ? (
                  <tr className="edge" title={`${monthName(d.month)} schedule (read only here)`}>
                    <th className="d">{DOW[dd.getDay()]} {short3(dd)} {dd.getDate()}</th>
                    {d.closed || !hasShifts(d)
                      ? <td className="span" colSpan={cols.length}>{d.banner || 'Closed'}</td>
                      : cols.map((n) => { const l = (d.shifts || {})[n] || 'OFF'; return <td key={n} className={`c k-${kind(l)}`}><span>{code(l)}</span></td> })}
                    <td className="evs">{eventsText(d, ', ')}</td>
                    {fair && <DayCount d={d} />}
                  </tr>
                ) : (
                <tr className={`${we ? 'we' : ''}${d.date === T ? ' tdy' : ''}${newWeek ? ' wkfirst' : ''}`}>
                  <th className="d"><button type="button" className="linkish" onClick={() => goDay(d.date)}>{DOW[dd.getDay()]} {dd.getDate()}</button></th>
                  {d.closed || !hasShifts(d)
                    ? <td className="span" colSpan={cols.length}>{d.banner || 'Closed'}</td>
                    : cols.map((n) => {
                      const l = (d.shifts || {})[n] || 'OFF'
                      const rb = isManager ? ruleBreaks(byName[n], d.date, l, off, stationOf(types, d, l), types) : []
                      const asked = isManager && (off.has(`${d.date}|${n}`) ? 'off' : off.want.get(`${d.date}|${n}`))
                      const reqd = isRequested(off, d.date, n, l)
                      return (
                        <td key={n} className={`c k-${kind(l)}${flagged.has(n) ? ' dup' : rb.length ? ' rule' : reqd ? ' reqd' : ''}${asked === 'off' && !working(l) ? ' askoff' : ''}${n === me.name ? ' mc' : ''}${isManager ? ' edit' : ''}${evLead[n] ? ' evlead' : ''}`}>
                          <button type="button" tabIndex={isManager ? 0 : -1} title={`${n}: ${working(l) ? l : 'Off'}${asked ? ` · asked for ${asked === 'off' ? 'the day off' : asked + 's'}` : ''}${rb.length ? ` (${rb.join('; ')})` : ''}${evLead[n] ? ` · Leads ${evLead[n].join(', ')}` : ''}`}
                            onClick={isManager ? () => ctx.openCell(d.date, n) : undefined}>{code(l)}</button>
                        </td>
                      )
                    })}
                  <td className={`evs${isManager ? ' edit' : ''}`}>
                    {isManager
                      ? <button type="button" className="evbtn" title="Add or change events and their leads" onClick={() => ctx.openDay(d.date)}>{(d.events || []).length ? <EventList d={d} showOff /> : <span className="evadd">+ Event</span>}</button>
                      : <EventList d={d} />}
                  </td>
                  {fair && <DayCount d={d} pattern={null} />}
                </tr>
                )}
                {wk && <CountRow label="Week" t={wk} fair={fair} gridStaff={gridStaff} />}
                </Fragment>
              )
            })}
          </tbody>
          {fair && <tfoot><CountRow label="Month" t={fair.month} fair={fair} gridStaff={gridStaff} /></tfoot>}
        </table>
      </div>
      <p className="muted small">Lunch order: {byDay(types).filter((t) => t.lunch).map((t) => `${code(t.label)} ${clock(t.lunch)}`).join(' · ')}</p>
      {isManager && <ManagerTools ctx={ctx} />}
    </>
  )
}

function ExcelButton({ ctx }) {
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try { await downloadExcel({ month: ctx.month, days: ctx.days, edgeDays: ctx.edgeDays, gridStaff: ctx.gridStaff, types: ctx.types, off: approvedOff(ctx.reqs, ctx.dayReqs), showCover: ctx.isManager }) }
    catch (e) { ctx.toast(/^The app was just updated/.test(e.message) ? e.message : `Couldn't make the file: ${e.message}`) }
    finally { setBusy(false) }
  }
  return (
    <button type="button" disabled={busy || !ctx.published} onClick={go}>
      {busy ? 'Preparing…' : `Excel file${ctx.published ? '' : ' · publish first'}`}
    </button>
  )
}

// Events in the Events column, with each event's lead in red. showOff = say when the lead is off that day.
function EventList({ d, showOff }) {
  return (d.events || []).map((e, i) => {
    const who = (d.event_leads || {})[e]
    const off = who && !working((d.shifts || {})[who])
    return (
      <Fragment key={e}>{i > 0 && ', '}{e}{who && <> <span className="evlead-name" title={`${who} leads ${e}`}>{who}</span>{showOff && off && <span className="evlead-off"> (off)</span>}</>}</Fragment>
    )
  })
}

const short3 = (x) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][x.getMonth()]

// "28 DEC – 3 JAN" for the Monday–Sunday week a date is in.
function weekBand(date) {
  const a = pd(weekKey(date)), b = pd(weekKey(date))
  b.setDate(b.getDate() + 6)
  const f = (x) => `${x.getDate()} ${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][x.getMonth()]}`
  return `${f(a)} – ${f(b)}`
}

// Shifts each person works in a week or the month. Out-of-range counts are highlighted.
// That day's opens · mids · closes, in the column after Events (managers). Under 4 closers is marked.
function DayCount({ d }) {
  if (d.closed || !hasShifts(d)) return <td className="dc" />
  const c = { open: 0, mid: 0, close: 0 }
  for (const l of Object.values(d.shifts || {})) if (working(l) && kind(l) in c) c[kind(l)]++
  const low = !d.edge && c.close < 4
  return <td className={`dc${low ? ' low' : ''}`} title={`${c.open} open${c.open === 1 ? '' : 's'}, ${c.mid} mid${c.mid === 1 ? '' : 's'}, ${c.close} close${c.close === 1 ? '' : 's'}${low ? ' (under 4 closers)' : ''}`}>{c.open} · {c.mid} · {c.close}</td>
}

function CountRow({ label, t, fair, gridStaff }) {
  const bad = new Set(fair.uneven(t))
  return (
    <tr className="cnt">
      <th className="d">{label}</th>
      {gridStaff.map((n) => {
        const inShare = fair.share.includes(n)
        const over = label === 'Week' && t.counts[n] > MAX_DAYS_PER_WEEK
        const cls = over ? 'over' : !inShare ? 'na' : t.counts[n] < t.lo ? 'lo' : t.counts[n] > t.hi ? 'hi' : ''
        const tip = over ? `More than ${MAX_DAYS_PER_WEEK} days this week` : !inShare ? 'Not in the equal share' : bad.has(n) ? `Fair range is ${t.lo}–${t.hi}` : ''
        const k = t.kinds?.[n] || { open: 0, mid: 0, close: 0 }
        return <td key={n} className={cls} title={`${tip ? tip + ' · ' : ''}${k.open} open${k.open === 1 ? '' : 's'}, ${k.mid} mid${k.mid === 1 ? '' : 's'}, ${k.close} close${k.close === 1 ? '' : 's'}`}>
          <span className="tot">{t.counts[n]}</span>{t.counts[n] > 0 && <span className="omc">{k.open}·{k.mid}·{k.close}</span>}</td>
      })}
      <td className="evs">even = {t.lo === t.hi ? t.lo : `${t.lo}–${t.hi}`} each</td>
      <td className="dc" title={`${label}: ${t.totals.open} opens, ${t.totals.mid} mids, ${t.totals.close} closes`}>{t.totals.open} · {t.totals.mid} · {t.totals.close}</td>
    </tr>
  )
}

function PublishBar({ ctx }) {
  const [busy, setBusy] = useState(false)
  async function setPublished(v) {
    setBusy(true)
    try {
      await must(supabase.from('months').upsert({ month: ctx.month, published: v }))
      ctx.toast(v ? `${monthName(ctx.month)} is now visible to staff` : `${monthName(ctx.month)} is hidden from staff`)
      ctx.reload()
    } catch (e) { ctx.toast(e.message) } finally { setBusy(false) }
  }
  return (
    <div className={`pubbar${ctx.published ? '' : ' draft'}`}>
      <span>{ctx.published ? <><b>Published.</b> Staff can see this month.</> : <><b>Draft.</b> Staff can't see this month yet.</>}</span>
      <div className="row-flex">
        <button className="btn sm" type="button" onClick={ctx.openFill}>Fill or regenerate…</button>
        {ctx.published
          ? <button className="btn sm ghost" type="button" disabled={busy} onClick={() => setPublished(false)}>Unpublish</button>
          : <button className="btn sm pri" type="button" disabled={busy} onClick={() => setPublished(true)}>Publish</button>}
      </div>
    </div>
  )
}

// Everyone's standing preferences, pair rules and upcoming requests, kept out of the way until needed:
// the card starts collapsed (and remembers if you open it), and each person is one line you tap to expand.
const PREFS_KEY = 'proshop-prefs-open'
function Preferences({ ctx }) {
  const T = todayIso()
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(PREFS_KEY) === '1' } catch { return false } })
  const [busy, setBusy] = useState('')
  const what = { off: 'Off', open: 'Opens only', close: 'Closes only' }
  const when = (r) => (r.start_date === r.end_date ? fmt(r.start_date) : `${fmt(r.start_date)} – ${fmt(r.end_date)}`)
  const rows = ctx.allStaff.filter((s) => s.active && s.on_schedule).map((p) => ({
    p,
    prefs: prefPhrases(p, ctx.allStaff, ctx.types, ctx.pairs),
    reqs: (ctx.dayReqs || []).filter((r) => r.staff_name === p.name && r.end_date >= T),
  })).filter((x) => x.prefs.length || x.reqs.length)
  const nReqs = rows.reduce((a, x) => a + x.reqs.length, 0)
  const pairRows = ctx.pairRules || []
  const pairGroups = {}
  for (const r of pairRows) {
    const k = [r.person_a, r.person_b].sort().join(' & ')
    ;(pairGroups[k] = pairGroups[k] || []).push(r)
  }
  const label = { opposite: 'Opposite shifts', same: 'Same shifts', cover: 'Never both off' }
  const toggle = (e) => { const v = e.currentTarget.open; setOpen(v); try { localStorage.setItem(PREFS_KEY, v ? '1' : '0') } catch { /* private mode */ } }
  async function removeRule(r) {
    setBusy(r.id)
    try { await must(supabase.from('pair_rules').delete().eq('id', r.id)); ctx.toast('Pair rule removed'); ctx.reload() }
    catch (e) { ctx.toast(e.message) } finally { setBusy('') }
  }
  return (
    <details className="card prefs" open={open} onToggle={toggle}>
      <summary>
        <h3 style={{ display: 'inline', margin: 0 }}>Preferences</h3>{' '}
        <span className="muted small">· {rows.length} {rows.length === 1 ? 'person' : 'people'} with rules{nReqs ? ` · ${nReqs} upcoming request${nReqs > 1 ? 's' : ''}` : ''} · {Object.keys(pairGroups).length || (ctx.pairRules ? 0 : 2)} pair rule{Object.keys(pairGroups).length === 1 ? '' : 's'}</span>
      </summary>

      <div className="prefsec">
        <div className="row-flex" style={{ justifyContent: 'space-between' }}>
          <b>Pair rules</b>
          <button className="btn sm" type="button" onClick={ctx.openPair}>Add pair rule</button>
        </div>
        {!ctx.pairRules ? (
          <p className="muted small" style={{ margin: '6px 0 0' }}>Using the built-in pairs (Jeremy & Abelino never both off; Shaw & Jenny never both off and on opposite shifts). Run <code>supabase/pairs.sql</code> once to manage them here.</p>
        ) : Object.keys(pairGroups).length ? (
          <ul className="pairlist">
            {Object.entries(pairGroups).map(([k, rs]) => (
              <li key={k}>
                <span className="pname">{k}</span>
                <span className="ptags">
                  {rs.map((r) => (
                    <span key={r.id} className="ptag">{label[r.kind]}
                      <button type="button" className="x" aria-label={`Remove ${label[r.kind]} for ${k}`} disabled={busy === r.id} onClick={() => removeRule(r)}>×</button>
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="muted small" style={{ margin: '6px 0 0' }}>No pair rules yet.</p>}
      </div>

      <RuleOrder ctx={ctx} />
      <ShiftTimes ctx={ctx} />
      <BusyDays ctx={ctx} />

      <div className="prefsec">
        <div className="row-flex" style={{ justifyContent: 'space-between' }}>
          <span><b>People</b> <span className="muted small">· tap a row to see everything, tap a name to change it</span></span>
          <button className="btn sm" type="button" onClick={ctx.openMix}>Shifts each week for several people…</button>
        </div>
        {rows.length ? (
          <div className="preflist">
            {rows.map(({ p, prefs, reqs }) => {
              const all = [...prefs, ...reqs.map((r) => `Asked: ${what[r.kind]} ${when(r)}`)]
              return (
                <details key={p.id || p.name} className="prow">
                  <summary>
                    <span className="pname">{p.name}</span>
                    <span className="pfirst">{all.slice(0, 2).join(' · ')}{all.length > 2 && <span className="more-n"> +{all.length - 2} more</span>}</span>
                  </summary>
                  <div className="ptags">
                    {prefs.map((t) => <span key={t} className="ptag">{t}</span>)}
                    {reqs.map((r) => <span key={r.id} className="ptag asked">Asked: {what[r.kind]} {when(r)}</span>)}
                    <button type="button" className="linkish small" onClick={() => ctx.openStaff(p)}>Change {p.name}'s preferences</button>
                  </div>
                </details>
              )
            })}
          </div>
        ) : <p className="muted small">No preferences set yet. Tap a name under Staff to add some.</p>}
      </div>
      <p className="muted small" style={{ margin: '8px 0 0' }}>One-time requests go on the Requests tab.</p>
    </details>
  )
}

// Which rule wins when Fill draft can't meet both (e.g. Shaw and Jenny's 5 days run out before
// Sunday: keep one of them on Sunday, or keep them both on Friday and Saturday).
function RuleOrder({ ctx }) {
  const current = ctx.ruleOrder
  const NAMES = RULE_NAMES
  const [order, setOrder] = useState(current)
  const [busy, setBusy] = useState(false)
  const saved = current.join()
  useEffect(() => { setOrder(current) }, [saved]) // eslint-disable-line react-hooks/exhaustive-deps
  const changed = order.join() !== saved
  const explain = {
    cover: 'A pair like Shaw & Jenny always has one of them working, even if one misses an always-works day',
    work_days: 'People always get their always-works days (like Fri/Sat), even if that leaves a day with both of a pair off',
  }
  const move = (i, by) => setOrder((o) => { const j = i + by; if (j < 0 || j >= o.length) return o; const n = [...o]; [n[i], n[j]] = [n[j], n[i]]; return n })
  async function save() {
    setBusy(true)
    try {
      await must(supabase.from('settings').upsert({ key: 'rule_order', value: order, updated_at: new Date().toISOString() }))
      ctx.toast('Saved. Fill draft will follow this order.'); ctx.reload()
    } catch (e) { ctx.toast(ctx.settings === null ? 'Re-run supabase/schema.sql first, then try again.' : e.message) } finally { setBusy(false) }
  }
  return (
    <div className="prefsec">
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <b>When rules clash</b>
        {changed && <div className="row-flex">
          <button className="btn sm ghost" type="button" onClick={() => setOrder(current)}>Undo</button>
          <button className="btn sm pri" type="button" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save order'}</button>
        </div>}
      </div>
      <p className="muted small" style={{ margin: '4px 0 6px' }}>When Fill draft can't follow both, the rule at the top wins.</p>
      <ol className="busylist rulelist">
        {order.map((k, i) => (
          <li key={k}>
            <span className="bn">{i + 1}</span>
            <span className="bd">{NAMES[k]}<span className="muted small" style={{ display: 'block', fontWeight: 400 }}>{explain[k]}</span></span>
            <span />
            <button type="button" className="mv" aria-label={`Move ${NAMES[k]} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button type="button" className="mv" aria-label={`Move ${NAMES[k]} down`} disabled={i === order.length - 1} onClick={() => move(i, 1)}>↓</button>
          </li>
        ))}
      </ol>
    </div>
  )
}

// Start and end times for opens, mids and closes, and each slot's lunch, starting from a chosen month.
// That month and every later one use them, until a later month has its own times. Earlier months keep theirs.
const to24 = (t) => { const m = String(t || '').match(/(\d+):(\d+)\s*(AM|PM)/i); if (!m) return ''; let h = +m[1] % 12; if (/pm/i.test(m[3])) h += 12; return `${String(h).padStart(2, '0')}:${m[2]}` }
const to12 = (v) => { const [h, mi] = v.split(':').map(Number); return `${h % 12 || 12}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
const mins = (v) => { const [h, mi] = v.split(':').map(Number); return h * 60 + mi }
const addMonths = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
function ShiftTimes({ ctx }) {
  const changes = ctx.timeChanges // null = the shift_times table isn't there yet (shift-times.sql not run)
  const [from, setFrom] = useState(ctx.month)
  useEffect(() => { setFrom(ctx.month) }, [ctx.month])
  const types = typesFor(ctx.baseTypes, changes || [], from)
  const source = timesSource(changes || [], from)
  const own = source === from
  const KINDS = [['open', 'Opens'], ['mid', 'Mids'], ['close', 'Closes']].filter(([k]) => types.some((t) => t.kind === k))
  const start = () => {
    const kinds = Object.fromEntries(KINDS.map(([k]) => { const t = types.find((x) => x.kind === k); return [k, { start: to24(t.start_time), end: to24(t.end_time) }] }))
    return { kinds, lunch: Object.fromEntries(types.map((t) => [t.label, to24(t.lunch)])) }
  }
  const savedKey = from + JSON.stringify(types.map((t) => [t.label, t.start_time, t.end_time, t.lunch]))
  const [v, setV] = useState(start)
  const [busy, setBusy] = useState(false)
  const [showLunch, setShowLunch] = useState(false)
  useEffect(() => { setV(start()) }, [savedKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const changed = JSON.stringify(v) !== JSON.stringify(start())
  const setK = (k, f, x) => setV((o) => ({ ...o, kinds: { ...o.kinds, [k]: { ...o.kinds[k], [f]: x } } }))
  // Months to choose from: every month in the app, plus the next 12 from today.
  const now = todayIso().slice(0, 7)
  const options = [...new Set([...ctx.months, ...Array.from({ length: 13 }, (_, i) => addMonths(now, i)), from])].sort()
  const starts = [...new Set((changes || []).map((r) => r.from_month))].sort()
  const later = starts.find((m) => m > from)
  async function save() {
    if (!changes) return ctx.toast('Run supabase/shift-times.sql in Supabase first, then try again.')
    for (const [k, name] of KINDS) {
      const x = v.kinds[k]
      if (!x.start || !x.end) return ctx.toast(`Enter both times for ${name.toLowerCase()}`)
      if (mins(x.end) <= mins(x.start)) return ctx.toast(`${name} end before they start`)
    }
    for (const t of types) {
      const l = v.lunch[t.label], x = v.kinds[t.kind]
      if (l && x && (mins(l) < mins(x.start) || mins(l) >= mins(x.end))) return ctx.toast(`${t.label}'s lunch (${to12(l)}) is outside its shift`)
    }
    setBusy(true)
    try {
      await must(supabase.from('shift_times').upsert(types.map((t) => ({
        from_month: from, label: t.label, start_time: to12(v.kinds[t.kind].start), end_time: to12(v.kinds[t.kind].end), lunch: v.lunch[t.label] ? to12(v.lunch[t.label]) : '',
      }))))
      ctx.toast(`Saved. ${monthName(from)}${later ? ` through ${monthName(addMonths(later, -1))}` : ' and later months'} use these times.`); ctx.reload()
    } catch (e) { ctx.toast(e.message) } finally { setBusy(false) }
  }
  async function remove() {
    if (!window.confirm(`Remove the times starting ${monthName(from)}? It goes back to ${timesSource(changes, addMonths(from, -1)) ? `the times from ${monthName(timesSource(changes, addMonths(from, -1)))}` : 'the original times'}.`)) return
    setBusy(true)
    try { await must(supabase.from('shift_times').delete().eq('from_month', from)); ctx.toast('Removed.'); ctx.reload() }
    catch (e) { ctx.toast(e.message) } finally { setBusy(false) }
  }
  const byLunch = {}
  for (const t of types) { const l = v.lunch[t.label]; if (l) (byLunch[l] = byLunch[l] || []).push(t.label) }
  const crowded = Object.entries(byLunch).filter(([, ls]) => ls.length > 2)
  return (
    <div className="prefsec">
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <b>Shift times</b>
        {changed && <div className="row-flex">
          <button className="btn sm ghost" type="button" onClick={() => setV(start())}>Undo</button>
          <button className="btn sm pri" type="button" disabled={busy} onClick={save}>{busy ? 'Saving…' : `Save from ${monthName(from).split(' ')[0]}`}</button>
        </div>}
      </div>
      <div className="row-flex" style={{ margin: '6px 0', flexWrap: 'wrap', gap: 8 }}>
        <label className="small" style={{ fontWeight: 600 }}>Starting
          {' '}<select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Times starting from month">
            {options.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        </label>
        <span className="muted small">
          {own ? `${monthName(from)} has its own times` : source ? `Same as ${monthName(source)} for now` : 'The original times for now'}
          {later ? ` · ${monthName(later)} has its own` : ''}
        </span>
        {own && <button type="button" className="linkish small" disabled={busy} onClick={remove}>Remove</button>}
      </div>
      <p className="muted small" style={{ margin: '0 0 6px' }}>Saved times apply from that month on (and its Excel download and calendar files). Earlier months keep their times.</p>
      {changes === null && <div className="note small" style={{ marginBottom: 6 }}>To save times by month, run <b>supabase/shift-times.sql</b> in Supabase once.</div>}
      <div className="times">
        {KINDS.map(([k, name]) => (
          <div key={k} className="trow">
            <span className="tk">{name}</span>
            <input type="time" step="900" value={v.kinds[k].start} onChange={(e) => setK(k, 'start', e.target.value)} aria-label={`${name} start`} />
            <span className="muted">to</span>
            <input type="time" step="900" value={v.kinds[k].end} onChange={(e) => setK(k, 'end', e.target.value)} aria-label={`${name} end`} />
          </div>
        ))}
      </div>
      <button type="button" className="linkish small" style={{ marginTop: 6 }} onClick={() => setShowLunch((x) => !x)}>{showLunch ? 'Hide lunch times' : 'Lunch times'}</button>
      {showLunch && (
        <div className="times lunches">
          {types.map((t) => (
            <div key={t.label} className="trow">
              <span className="tk">{t.label}</span>
              <input type="time" step="900" value={v.lunch[t.label] || ''} onChange={(e) => setV((o) => ({ ...o, lunch: { ...o.lunch, [t.label]: e.target.value } }))} aria-label={`${t.label} lunch`} />
            </div>
          ))}
          {crowded.length > 0 && <p className="small" style={{ margin: '4px 0 0', color: '#b45309' }}>More than 2 at lunch at {crowded.map(([l, ls]) => `${to12(l)} (${ls.join(', ')})`).join('; ')}.</p>}
        </div>
      )}
    </div>
  )
}

// Weekdays from busiest to quietest. Fill draft fills the busiest days first, so when there aren't
// enough people, shifts are cut from the bottom of this list first.
function BusyDays({ ctx }) {
  const [order, setOrder] = useState(ctx.busyOrder)
  const [busy, setBusy] = useState(false)
  const saved = ctx.busyOrder.join()
  useEffect(() => { setOrder(ctx.busyOrder) }, [saved]) // eslint-disable-line react-hooks/exhaustive-deps
  const DAYN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const changed = order.join() !== ctx.busyOrder.join()
  const move = (i, by) => setOrder((o) => {
    const j = i + by
    if (j < 0 || j >= o.length) return o
    const n = [...o]; [n[i], n[j]] = [n[j], n[i]]; return n
  })
  async function save() {
    setBusy(true)
    try {
      await must(supabase.from('settings').upsert({ key: 'busy_order', value: order, updated_at: new Date().toISOString() }))
      ctx.toast('Busiest days saved. Fill draft will use this order.'); ctx.reload()
    } catch (e) { ctx.toast(ctx.settings === null ? 'Re-run supabase/schema.sql first, then try again.' : e.message) } finally { setBusy(false) }
  }
  return (
    <div className="prefsec">
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <b>Busiest days</b>
        {changed && <div className="row-flex">
          <button className="btn sm ghost" type="button" onClick={() => setOrder(ctx.busyOrder)}>Undo</button>
          <button className="btn sm pri" type="button" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save order'}</button>
        </div>}
      </div>
      <p className="muted small" style={{ margin: '4px 0 6px' }}>Busiest at the top. When there aren't enough people, Fill draft cuts shifts from the bottom of the list first. Every day still keeps at least one mid.</p>
      <ol className="busylist">
        {order.map((d, i) => (
          <li key={d}>
            <span className="bn">{i + 1}</span>
            <span className="bd">{DAYN[d]}</span>
            <span className="bt muted small">{i === 0 ? 'busiest' : i === order.length - 1 ? 'quietest · cut first' : ''}</span>
            <button type="button" className="mv" aria-label={`Move ${DAYN[d]} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button type="button" className="mv" aria-label={`Move ${DAYN[d]} down`} disabled={i === order.length - 1} onClick={() => move(i, 1)}>↓</button>
          </li>
        ))}
      </ol>
    </div>
  )
}

function ManagerTools({ ctx }) {
  const [m, setM] = useState('')
  const [busy, setBusy] = useState(false)

  async function createMonth() {
    if (!/^\d{4}-\d{2}$/.test(m)) { ctx.toast('Pick a month first'); return }
    setBusy(true)
    try {
      await must(supabase.rpc('create_month', { p_month: m }))
      ctx.toast(`${monthName(m)} created`)
      ctx.setMonth(m); ctx.reload()
    } catch (e) { ctx.toast(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="cols" style={{ marginTop: 20 }}>
      <div className="card">
        <h3>Staff</h3>
        <p className="muted small">Tap a name to set their rules (days off, opens or closes only, equal share), make them a manager, or remove them. ★ = manager.</p>
        <div className="row-flex">
          {ctx.allStaff.map((s) => (
            <button key={s.id} type="button" className={`ev evbtn${s.active ? '' : ' noemail'}`} onClick={() => ctx.openStaff(s)}>
              {s.name}{s.role === 'manager' ? ' ★' : ''}{!s.active ? ' (removed)' : ''}
            </button>
          ))}
        </div>
        <button className="btn" type="button" style={{ marginTop: 10 }} onClick={() => ctx.openStaff(null)}>Add a person</button>
      </div>
      <div className="card">
        <h3>Start a new month</h3>
        <p className="muted small">Creates every day of the month with everyone off, ready to fill in from the grid.</p>
        <div className="row-flex">
          <input className="inp" type="month" value={m} onChange={(e) => setM(e.target.value)} aria-label="Month to create" />
          <button className="btn" type="button" disabled={busy} onClick={createMonth}>{busy ? 'Creating…' : 'Create'}</button>
        </div>
      </div>
    </div>
  )
}
