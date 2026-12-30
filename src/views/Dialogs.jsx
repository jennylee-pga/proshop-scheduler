import { Fragment, useEffect, useState } from 'react'
import Modal from '../components/Modal.jsx'
import Avatar from '../components/Avatar.jsx'
import { removeStaffPhoto, setStaffPhoto } from '../lib/photo.js'
import { supabase, must } from '../supabase.js'
import { DOW, DOWL, byDay, code, fmt, hasShifts, info, monthName, span, stationList, stationOf, todayIso, working } from '../lib/schedule.js'
import { MIN_CLOSERS, approvedOff, slotNames, clearForRegenerate, fillDraft, patternFrom, ruleBreaks, shortText } from '../lib/rules.js'

export function RequestDialog({ ctx, type, date, slot, onClose }) {
  const { me, days, gridStaff } = ctx
  const T = todayIso()
  const myDays = days.filter((d) => d.date >= T && hasShifts(d) && !d.closed && working((d.shifts || {})[me.name]))
  const [t, setT] = useState(type === 'timeoff' ? 'timeoff' : 'swap')
  const [dt, setDt] = useState(date && myDays.some((d) => d.date === date) ? date : myDays[0]?.date || '')
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')

  if (type === 'pickup') {
    return (
      <Modal title={`Pick up ${slot}`} submitLabel="Send request" onClose={onClose} onSubmit={async () => {
        await must(supabase.from('requests').insert({ type: 'pickup', date, slot, from_staff: me.name, note }))
        ctx.toast('Request sent to your manager'); ctx.reload()
      }}>
        <p>{fmt(date, true)} · {span(ctx.types, slot)}</p>
        <label className="f">Note for your manager (optional)<input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </Modal>
    )
  }

  if (!myDays.length) {
    return (
      <Modal title="New request" submitLabel="OK" onClose={onClose} onSubmit={async () => {}}>
        <p>You have no upcoming shifts this month to swap or take off.</p>
      </Modal>
    )
  }

  const day = days.find((d) => d.date === dt)
  const others = gridStaff.filter((n) => n !== me.name)

  return (
    <Modal title="New request" submitLabel="Send request" onClose={onClose} onSubmit={async () => {
      if (t === 'swap' && !to) throw new Error('Pick who to swap with')
      await must(supabase.from('requests').insert({ type: t, date: dt, to_staff: t === 'swap' ? to : null, from_staff: me.name, note }))
      ctx.toast('Request sent to your manager'); ctx.reload()
    }}>
      <label className="f">What do you need?
        <select value={t} onChange={(e) => setT(e.target.value)}>
          <option value="swap">Swap with someone</option>
          <option value="timeoff">Ask for the day off</option>
        </select>
      </label>
      <label className="f">Which shift
        <select value={dt} onChange={(e) => setDt(e.target.value)}>
          {myDays.map((d) => <option key={d.date} value={d.date}>{fmt(d.date)} · {d.shifts[me.name]}</option>)}
        </select>
      </label>
      {t === 'swap' && (
        <label className="f">Swap with
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Choose a person…</option>
            {others.map((n) => { const l = (day?.shifts || {})[n] || 'OFF'; return <option key={n} value={n}>{n} · {working(l) ? l : 'Off that day'}</option> })}
          </select>
        </label>
      )}
      <label className="f">Note (optional)<input maxLength={200} placeholder="e.g. Already talked to them" value={note} onChange={(e) => setNote(e.target.value)} /></label>
    </Modal>
  )
}

export function CellDialog({ ctx, date, name, onClose }) {
  const d = ctx.days.find((x) => x.date === date)
  const cur = (d?.shifts || {})[name] || 'OFF'
  const opts = [...byDay(ctx.types).map((t) => t.label), 'OFF']
  if (!opts.includes(cur)) opts.unshift(cur)
  const [v, setV] = useState(cur)
  const person = ctx.allStaff.find((s) => s.name === name)
  const off = approvedOff(ctx.reqs, ctx.dayReqs)
  const stations = stationList(ctx.types)
  const dflt = (l) => stationOf(ctx.types, null, l)
  const [am, setAm] = useState(stationOf(ctx.types, d, cur).am)
  const [pm, setPm] = useState(stationOf(ctx.types, d, cur).pm)
  const pickShift = (l) => { setV(l); const s = stationOf(ctx.types, d, l); setAm(s.am); setPm(s.pm) }
  const why = (o) => ruleBreaks(person, date, o, off, o === v ? { am, pm } : stationOf(ctx.types, d, o), ctx.types)
  return (
    <Modal title={`${name} · ${fmt(date, true)}`} onClose={onClose} onSubmit={async () => {
      if (v !== cur) await must(supabase.rpc('set_shift', { p_date: date, p_name: name, p_label: v }))
      if (working(v)) {
        // A station change applies to this shift number on this day only.
        const next = { ...(d?.stations || {}) }
        const def = dflt(v)
        if (am === def.am && pm === def.pm) delete next[v]; else next[v] = { am, pm }
        if (JSON.stringify(next) !== JSON.stringify(d?.stations || {})) {
          await must(supabase.from('days').update({ stations: next, updated_at: new Date().toISOString() }).eq('date', date))
        }
      }
      ctx.toast('Saved'); ctx.reload()
    }}>
      <label className="f">Shift
        <select value={v} onChange={(e) => pickShift(e.target.value)}>
          {opts.map((o) => { const i = info(ctx.types, o), w = why(o); return <option key={o} value={o}>{o === 'OFF' ? 'Off' : o}{i.lunch ? ` · lunch ${i.lunch}` : ''}{w.length ? ` ⚠ ${w[0].replace(name + ' ', '')}` : ''}</option> })}
        </select>
      </label>
      {working(v) && stations.length > 0 && (
        <div className="row-flex">
          <label className="f" style={{ flex: 1 }}>Before lunch
            <select value={am} onChange={(e) => setAm(e.target.value)}>{stations.map((s) => <option key={s}>{s}</option>)}</select>
          </label>
          <label className="f" style={{ flex: 1 }}>After lunch
            <select value={pm} onChange={(e) => setPm(e.target.value)}>{stations.map((s) => <option key={s}>{s}</option>)}</select>
          </label>
        </div>
      )}
      {working(v) && (am !== dflt(v).am || pm !== dflt(v).pm) && <p className="muted small" style={{ margin: 0 }}>Station change is for {v} on this day only. Usually: {dflt(v).am} → {dflt(v).pm}.</p>}
      {why(v).length > 0 && <div className="note">{why(v).join('. ')}. You can still save it; it'll be outlined in amber on the grid.</div>}
    </Modal>
  )
}

export function DayDialog({ ctx, date, onClose }) {
  const d = ctx.days.find((x) => x.date === date) || {}
  const [events, setEvents] = useState(d.events || [])
  const [leads, setLeads] = useState(d.event_leads || {}) // { "Ladies Ball Toss": "Abbie" }
  const [draft, setDraft] = useState('')
  // Who can lead: everyone working that day first, then the rest (marked off).
  const onDay = ctx.gridStaff.filter((n) => working((d.shifts || {})[n]))
  const offDay = ctx.gridStaff.filter((n) => !onDay.includes(n))
  const [banner, setBanner] = useState(d.banner || '')
  const [closed, setClosed] = useState(!!d.closed)
  const [unf, setUnf] = useState((d.unfilled || []).join(', '))
  const [repeat, setRepeat] = useState(false)
  const dow = new Date(date + 'T12:00').getDay()
  // Other days this month on the same weekday, from this day on (for "every Monday").
  const sameDays = ctx.days.filter((x) => x.date > date && new Date(x.date + 'T12:00').getDay() === dow && !x.closed)
  // Event names used before (this month and the neighbouring days), to pick from.
  const known = [...new Set([...ctx.days, ...(ctx.edgeDays || [])].flatMap((x) => x.events || []))].sort()
  const add = () => {
    const v = draft.trim()
    if (!v) return
    if (!events.some((e) => e.toLowerCase() === v.toLowerCase())) setEvents((x) => [...x, v])
    setDraft('')
  }
  const added = events.filter((e) => !(d.events || []).includes(e))
  return (
    <Modal title={`Edit ${fmt(date, true)}`} onClose={onClose} onSubmit={async () => {
      const list = draft.trim() && !events.includes(draft.trim()) ? [...events, draft.trim()] : events
      const eventLeadsNow = Object.fromEntries(Object.entries(leads).filter(([e, n]) => n && list.includes(e)))
      const hadLeads = Object.keys(d.event_leads || {}).length > 0
      if (Object.keys(eventLeadsNow).length || hadLeads) {
        try { await must(supabase.from('days').update({ event_leads: eventLeadsNow }).eq('date', date)) }
        catch (e) { throw new Error(/event_leads/.test(e.message) ? 'To save event leads, run supabase/event-leads.sql in Supabase first.' : e.message) }
      }
      await must(supabase.from('days').update({
        events: list,
        banner: banner.trim(),
        closed,
        unfilled: unf.split(',').map((s) => s.trim()).filter(Boolean),
        updated_at: new Date().toISOString(),
      }).eq('date', date))
      const newOnes = list.filter((e) => !(d.events || []).includes(e))
      if (repeat && newOnes.length && sameDays.length) {
        await must(supabase.from('days').upsert(sameDays.map((x) => ({
          date: x.date, month: x.month, shifts: x.shifts,
          events: [...(x.events || []), ...newOnes.filter((e) => !(x.events || []).includes(e))],
          updated_at: new Date().toISOString(),
        }))))
      }
      ctx.toast(repeat && newOnes.length && sameDays.length ? `Saved. Also added to ${sameDays.length} more ${DOWL[dow]}${sameDays.length > 1 ? 's' : ''}.` : 'Day updated'); ctx.reload()
    }}>
      <div className="f">
        <span style={{ fontWeight: 600, fontSize: 15 }}>Events</span>
        {events.length > 0 ? (
          <div className="evlist">
            {events.map((e) => (
              <span key={e} className="evchip">{e}<button type="button" aria-label={`Remove ${e}`} onClick={() => setEvents((x) => x.filter((y) => y !== e))}>×</button></span>
            ))}
          </div>
        ) : null}
        {events.length > 0 ? (
          <div className="f" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 600 }}>Event lead <span className="muted" style={{ fontWeight: 400 }}>(shown in red on the schedule)</span></span>
            {events.map((e) => (
              <div key={e} className="leadrow">
                <span className="ev">{e}</span>
                <select value={leads[e] || ''} onChange={(x) => setLeads((o) => ({ ...o, [e]: x.target.value }))} aria-label={`Lead for ${e}`}>
                  <option value="">No lead</option>
                  {onDay.length > 0 && <optgroup label="Working this day">{onDay.map((n) => <option key={n} value={n}>{n} · {code(d.shifts[n])}</option>)}</optgroup>}
                  {offDay.length > 0 && <optgroup label="Off this day">{offDay.map((n) => <option key={n} value={n}>{n} (off)</option>)}</optgroup>}
                </select>
              </div>
            ))}
            {events.some((e) => leads[e] && !onDay.includes(leads[e])) && <span className="small" style={{ color: '#b91c1c' }}>{events.filter((e) => leads[e] && !onDay.includes(leads[e])).map((e) => leads[e]).join(', ')} {events.filter((e) => leads[e] && !onDay.includes(leads[e])).length > 1 ? 'are' : 'is'} off this day.</span>}
          </div>
        ) : <span className="muted small">No events yet.</span>}
        <div className="row-flex" style={{ gap: 8 }}>
          <input style={{ flex: 1 }} value={draft} list="known-events" placeholder="e.g. Ladies Ball Toss" aria-label="New event name"
            onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
          <button type="button" className="btn sm" onClick={add} disabled={!draft.trim()}>Add</button>
        </div>
        <datalist id="known-events">{known.map((e) => <option key={e} value={e} />)}</datalist>
        {sameDays.length > 0 && (added.length > 0 || draft.trim()) && (
          <label className="check"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
            Also add {[...added, ...(draft.trim() && !events.includes(draft.trim()) ? [draft.trim()] : [])].map((e) => `“${e}”`).join(', ')} to every {DOWL[dow]} after this in {monthName(d.month || ctx.month)} ({sameDays.length} more)</label>
        )}
      </div>
      <label className="f">Banner (e.g. tournament name)<input value={banner} onChange={(e) => setBanner(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} /> Course closed this day</label>
      <label className="f">Shifts needing cover (comma separated)<input value={unf} onChange={(e) => setUnf(e.target.value)} placeholder="e.g. Open 3" /></label>
    </Modal>
  )
}

// A manager adds or changes someone's photo. It saves straight away (separately from the Save button).
function PhotoField({ ctx, person }) {
  const [url, setUrl] = useState(person.photo_url || '')
  const [busy, setBusy] = useState(false)
  if (!ctx.isManager) return null
  const run = async (fn, done) => {
    setBusy(true)
    try { await fn(); ctx.toast(done); ctx.reload() } catch (e) { ctx.toast(e.message) } finally { setBusy(false) }
  }
  const pick = (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (f) run(async () => setUrl(await setStaffPhoto({ ...person, photo_url: url }, f)), 'Photo saved')
  }
  return (
    <div className="photo-field">
      <Avatar person={{ name: person.name, photo_url: url }} size={64} />
      <div className="row-flex">
        <label className={`btn sm${busy ? ' disabled' : ''}`}>
          {busy ? 'Saving…' : url ? 'Change photo' : 'Add photo'}
          <input type="file" accept="image/*" onChange={pick} disabled={busy} hidden />
        </label>
        {url && !busy && <button type="button" className="btn sm ghost" onClick={() => run(async () => { await removeStaffPhoto({ ...person, photo_url: url }); setUrl('') }, 'Photo removed')}>Remove</button>}
      </div>
    </div>
  )
}

export function StaffDialog({ ctx, person, onClose }) {
  const isNew = !person
  const [name, setName] = useState(person?.name || '')
  const [email, setEmail] = useState(person?.email || '')
  const [role, setRole] = useState(person?.role || 'staff')
  const [onSchedule, setOnSchedule] = useState(person ? person.on_schedule : true)
  const [active, setActive] = useState(person ? person.active : true)
  const [daysOff, setDaysOff] = useState(person?.days_off || [])
  const [shiftKind, setShiftKind] = useState(person?.shift_kind || 'any')
  const [equalShare, setEqualShare] = useState(person ? person.equal_share !== false : true)
  const [okStations, setOkStations] = useState(person?.stations || [])
  const [canLead, setCanLead] = useState(person ? person.can_lead !== false : true)
  const allStations = stationList(ctx.types)
  const toggleStation = (s) => setOkStations((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]))
  const toggleDay = (d) => setDaysOff((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d].sort()))
  const [workDays, setWorkDays] = useState(person?.work_days || [])
  // Shifts they can't work on a given weekday, e.g. { "1": ["close"] } = no closes on Mondays.
  const [noShifts, setNoShifts] = useState(person?.no_shifts || {})
  const toggleNo = (d, k) => setNoShifts((x) => {
    const cur = x[d] || [], next = cur.includes(k) ? cur.filter((y) => y !== k) : [...cur, k]
    const out = { ...x }
    if (next.length) out[d] = next; else delete out[d]
    return out
  })
  const toggleWork = (d) => setWorkDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d].sort()))
  // A set mix of shifts each week (e.g. 3 opens, 1 mid, 1 close), with the days they close on.
  const [mixOn, setMixOn] = useState(!!person?.week_mix)
  const [mix, setMix] = useState({ open: 3, mid: 1, close: 1, close_days: [], close_pref: [], ...(person?.week_mix || {}) })
  const setMixN = (k, v) => setMix((m) => ({ ...m, [k]: Math.max(0, Math.min(5, +v || 0)) }))
  const toggleMixDay = (key, d) => setMix((m) => ({ ...m, [key]: (m[key] || []).includes(d) ? m[key].filter((y) => y !== d) : [...(m[key] || []), d] }))
  const self = person && person.id === ctx.me.id

  return (
    <Modal title={isNew ? 'Add a person' : person.name} onClose={onClose} onSubmit={async () => {
      const mail = email.trim().toLowerCase()
      if (mixOn && mix.open + mix.mid + mix.close > 5) throw new Error('A week can have at most 5 shifts')
      if (mixOn && mix.close > 0 && (mix.close_days || []).length && !(mix.close_days || []).some((d) => !daysOff.includes(d))) throw new Error('Pick at least one close day they work')
      if (role === 'manager' && !mail) throw new Error('Managers need a sign-in email')
      const row = { email: role === 'manager' ? mail : null, role, on_schedule: onSchedule, active,
        days_off: daysOff, work_days: workDays, no_shifts: noShifts,
        ...(mixOn || person?.week_mix ? { week_mix: mixOn ? mix : null } : {}), shift_kind: shiftKind, equal_share: equalShare, stations: okStations, can_lead: canLead }
      if (isNew) {
        if (!name.trim()) throw new Error('Enter a name')
        const maxSort = Math.max(0, ...ctx.staff.map((s) => s.sort || 0))
        await must(supabase.from('staff').insert({ ...row, name: name.trim(), sort: maxSort + 1 }))
        ctx.toast(`${name.trim()} added`)
      } else {
        await must(supabase.from('staff').update(row).eq('id', person.id))
        ctx.toast('Saved')
      }
      ctx.reload()
    }}>
      {isNew && <label className="f">Name (as it should appear on the schedule)<input value={name} onChange={(e) => setName(e.target.value)} /></label>}
      {isNew ? <p className="muted small" style={{ margin: 0 }}>You can add a photo after saving.</p> : <PhotoField ctx={ctx} person={person} />}
      <label className="f">Role
        <select value={role} onChange={(e) => setRole(e.target.value)} disabled={self}>
          <option value="staff">Staff (no sign-in)</option>
          <option value="manager">Manager (signs in to edit and approve)</option>
        </select>
      </label>
      {role === 'manager' && <>
        <label className="f">Manager sign-in email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@thequarrygc.com" /></label>
        <p className="muted small" style={{ margin: 0 }}>Then create their password in Supabase: Authentication → Users → Add user.</p>
      </>}
      <label className="check"><input type="checkbox" checked={onSchedule} onChange={(e) => setOnSchedule(e.target.checked)} /> Shows as a column on the schedule</label>
      {onSchedule && <>
        <h3 style={{ margin: '6px 0 0' }}>Scheduling rules</h3>
        <div className="f" role="group" aria-label="Days off every week">
          <span style={{ fontWeight: 600, fontSize: 15 }}>Days off every week</span>
          <div className="days-pick">
            {DOW.map((d, i) => (
              <label key={d}><input type="checkbox" checked={daysOff.includes(i)} onChange={() => toggleDay(i)} aria-label={DOWL[i]} />{d}</label>
            ))}
          </div>
        </div>
        <div className="f" role="group" aria-label="Days they always work">
          <span style={{ fontWeight: 600, fontSize: 15 }}>Always works <span className="muted small">(unless they ask for the day off)</span></span>
          <div className="days-pick">
            {DOW.map((d, i) => (
              <label key={d}><input type="checkbox" checked={workDays.includes(i)} disabled={daysOff.includes(i)} onChange={() => toggleWork(i)} aria-label={`Always works ${DOWL[i]}`} />{d}</label>
            ))}
          </div>
        </div>
        <label className="f">Shifts they work
          <select value={shiftKind} onChange={(e) => setShiftKind(e.target.value)}>
            <option value="any">Opens and closes</option>
            <option value="prefer_open">Opens, closes only when needed</option>
            <option value="open">Opens only</option>
            <option value="close">Closes only</option>
          </select>
        </label>
        <div className="f" role="group" aria-label="Shifts they can't work on certain days">
          <span style={{ fontWeight: 600, fontSize: 15 }}>Can't work on certain days <span className="muted small">(e.g. no closes on Mondays)</span></span>
          <table className="noshift">
            <thead><tr><th /><th>No opens</th><th>No mids</th><th>No closes</th></tr></thead>
            <tbody>
              {DOW.map((d, i) => (
                <tr key={d} className={daysOff.includes(i) ? 'dim' : ''}>
                  <th>{d}</th>
                  {['open', 'mid', 'close'].map((k) => (
                    <td key={k}><input type="checkbox" aria-label={`No ${k}s on ${DOWL[i]}`} disabled={daysOff.includes(i)}
                      checked={(noShifts[i] || []).includes(k)} onChange={() => toggleNo(i, k)} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="f" role="group" aria-label="Shifts each week">
          <label className="check"><input type="checkbox" checked={mixOn} onChange={(e) => setMixOn(e.target.checked)} /> <span><b>Set shifts each week</b> <span className="muted small">(e.g. 3 opens, 1 mid, 1 close)</span></span></label>
          {mixOn && <>
            <div className="row-flex" style={{ gap: 10 }}>
              {[['open', 'Opens'], ['mid', 'Mids'], ['close', 'Closes']].map(([k, t]) => (
                <label key={k} className="small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{t}
                  <input type="number" min={0} max={5} style={{ width: 56 }} value={mix[k]} onChange={(e) => setMixN(k, e.target.value)} aria-label={`${t} each week`} /></label>
              ))}
              <span className="muted small">= {mix.open + mix.mid + mix.close} days a week</span>
            </div>
            {mix.close > 0 && <>
              <span className="small" style={{ fontWeight: 600 }}>Closes only on <span className="muted" style={{ fontWeight: 400 }}>(none ticked = any day)</span></span>
              <div className="days-pick">
                {DOW.map((d, i) => <label key={d} className={daysOff.includes(i) ? 'dim' : ''}><input type="checkbox" checked={(mix.close_days || []).includes(i)} disabled={daysOff.includes(i)} onChange={() => toggleMixDay('close_days', i)} aria-label={`Can close ${DOWL[i]}`} />{d}</label>)}
              </div>
              <span className="small" style={{ fontWeight: 600 }}>Would rather close on</span>
              <div className="days-pick">
                {DOW.map((d, i) => <label key={d}><input type="checkbox" checked={(mix.close_pref || []).includes(i)} disabled={daysOff.includes(i) || ((mix.close_days || []).length > 0 && !(mix.close_days || []).includes(i))} onChange={() => toggleMixDay('close_pref', i)} aria-label={`Prefers to close ${DOWL[i]}`} />{d}</label>)}
              </div>
            </>}
            <p className="muted small" style={{ margin: 0 }}>Fill draft gives them exactly this each Monday–Sunday week (counting days already scheduled, including the other month's), and the fix list flags a week that doesn't match.</p>
          </>}
        </div>
        <label className="check"><input type="checkbox" checked={canLead} onChange={(e) => setCanLead(e.target.checked)} /> Can run the opening or closing procedure (Open 1 / Close 10)</label>
        {allStations.length > 0 && (
          <div className="f" role="group" aria-label="Stations they can work">
            <span style={{ fontWeight: 600, fontSize: 15 }}>Stations they can work <span className="muted small">(none ticked = any)</span></span>
            <div className="days-pick">
              {allStations.map((s) => <label key={s}><input type="checkbox" checked={okStations.includes(s)} onChange={() => toggleStation(s)} />{s}</label>)}
            </div>
          </div>
        )}
        <label className="check"><input type="checkbox" checked={equalShare} onChange={(e) => setEqualShare(e.target.checked)} /> Counts toward the equal share (Fill draft schedules them and evens out their shifts)</label>
      </>}
      {!isNew && !self && <label className="check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (uncheck to remove from the schedule)</label>}
    </Modal>
  )
}

// Fill every empty slot on future days of this month, following everyone's rules
// and evening out shifts week by week, then across the month.
export function FillDialog({ ctx, onClose }) {
  const { days, types, month } = ctx
  const max = { open: types.filter((t) => t.kind === 'open').length, mid: types.filter((t) => t.kind === 'mid').length, close: types.filter((t) => t.kind === 'close').length }
  const minOf = (k) => (k === 'close' ? Math.min(MIN_CLOSERS, max.close) : 0)
  const [pattern, setPattern] = useState(null)
  const [source, setSource] = useState('')
  const [mode, setMode] = useState('empty') // 'empty' = fill empty slots, 'redo' = start over
  // People normally scheduled by hand (outside the equal share, e.g. Shaw and Jenny). Switch one on
  // to let this fill schedule them too, under the same rules and even split as everyone else.
  const handPicked = ctx.allStaff.filter((p) => p.active && p.on_schedule && p.equal_share === false)
  const [include, setInclude] = useState([])
  const toggle = (n) => setInclude((x) => (x.includes(n) ? x.filter((y) => y !== n) : [...x, n]))
  const staffForFill = ctx.allStaff.map((p) => (include.includes(p.name) ? { ...p, equal_share: true } : p))

  // Start from how many opens and closes each weekday had last month (or this month so far).
  useEffect(() => {
    let live = true
    ;(async () => {
      const [y, m] = month.split('-').map(Number)
      const prevMonth = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
      let p = patternFrom(days), src = `this month so far`
      if (p.every((x) => !x)) {
        try {
          const prev = await must(supabase.from('days').select('*').eq('month', prevMonth))
          p = patternFrom(prev); src = monthName(prevMonth)
        } catch { /* fall through to defaults */ }
      }
      if (p.every((x) => !x)) src = 'every slot'
      const clamp = (x) => ({ open: Math.min(x.open, max.open), mid: Math.min(x.mid || 0, max.mid), close: Math.min(Math.max(x.close, minOf('close')), max.close) })
      if (live) { setPattern(p.map((x) => clamp(x || { open: max.open, mid: 0, close: max.close }))); setSource(src) }
    })()
    return () => { live = false }
  }, [days, month, max.open, max.mid, max.close])

  const set = (i, k, v) => setPattern((p) => p.map((x, j) => (j === i ? { ...x, [k]: Math.max(minOf(k), Math.min(max[k], +v || 0)) } : x)))
  const T = todayIso()
  // Which shifts to fill first when a day is short. Worded from the counts above, and saved for next time.
  const [slotOrder, setSlotOrder] = useState(ctx.slotOrder)
  const names = pattern ? slotNames(pattern) : {}
  const shown = slotOrder.filter((k) => names[k])
  const moveSlot = (k, by) => setSlotOrder((o) => {
    const i = shown.indexOf(k), other = shown[i + by]
    if (!other) return o
    const n = [...o], a = n.indexOf(k), b = n.indexOf(other); [n[a], n[b]] = [n[b], n[a]]; return n
  })

  return (
    <Modal title={`Fill draft · ${monthName(month)}`} submitLabel={mode === 'redo' ? 'Regenerate' : 'Fill empty slots'} onClose={onClose} onSubmit={async () => {
      if (!pattern) throw new Error('Still loading')
      const redo = mode === 'redo'
      if (slotOrder.join() !== ctx.slotOrder.join()) {
        try { await must(supabase.from('settings').upsert({ key: 'slot_order', value: slotOrder, updated_at: new Date().toISOString() })) } catch { /* still fill with it */ }
      }
      const start = redo ? clearForRegenerate({ days, staff: staffForFill, from: T }) : days
      // Pair rules from the Preferences card: opposite shifts, and never both off.
      const r = fillDraft({ days: start, staff: staffForFill, types, pattern, off: approvedOff(ctx.reqs, ctx.dayReqs), from: T, shuffle: redo,
        opposite: ctx.pairs.opposite, cover: ctx.pairs.cover, same: ctx.pairs.same, busyOrder: ctx.busyOrder, context: ctx.edgeDays, ruleOrder: ctx.ruleOrder, slotOrder })
      // When starting over, every cleared day is saved, even one that ends up with nobody added.
      const byDate = Object.fromEntries(r.changed.map((d) => [d.date, d]))
      const rows = redo ? start.filter((d, i) => d !== days[i]).map((d) => byDate[d.date] || d) : r.changed
      if (rows.length) {
        await must(supabase.from('days').upsert(rows.map((d) => ({
          date: d.date, month: d.month, shifts: d.shifts, unfilled: d.unfilled, updated_at: new Date().toISOString(),
        }))))
      }
      ctx.toast(r.short.length
        ? `Filled ${r.filled} shifts. Nobody available for: ${shortText(r.short.slice(0, 4))}${r.short.length > 4 ? '…' : ''}`
        : r.filled ? `${redo ? 'Regenerated' : 'Filled'} ${r.filled} shifts. Review the grid${ctx.published ? '' : ', then publish'}.` : 'Nothing to fill: every slot is already taken.')
      ctx.reload()
    }}>
      <div className="f" role="radiogroup" aria-label="How to fill">
        <label className="check"><input type="radio" name="fillmode" checked={mode === 'empty'} onChange={() => setMode('empty')} /> <span><b>Fill empty slots</b> <span className="muted small">· keeps every shift already on the grid</span></span></label>
        <label className="check"><input type="radio" name="fillmode" checked={mode === 'redo'} onChange={() => setMode('redo')} /> <span><b>Start over</b> <span className="muted small">· clears and refills everyone in the equal share; each run comes out different</span></span></label>
      </div>
      {handPicked.length > 0 && (
        <div className="f">
          <span style={{ fontWeight: 600, fontSize: 15 }}>Also schedule</span>
          {handPicked.map((p) => (
            <label key={p.name} className="switch">
              <input type="checkbox" role="switch" checked={include.includes(p.name)} onChange={() => toggle(p.name)} />
              <span className="track" aria-hidden="true"><span className="knob" /></span>
              <span>{p.name} <span className="muted small">{include.includes(p.name) ? '· Fill draft schedules them this time' : '· left as you scheduled them'}</span></span>
            </label>
          ))}
          {include.length > 0 && ctx.pairs.opposite.filter((pr) => pr.some((n) => include.includes(n))).map(([a, b]) => (
            <span key={a + b} className="muted small">On days they both work, {a} and {b} get opposite shifts: one opens, the other closes.</span>
          ))}
          {include.length > 0 && (ctx.pairs.same || []).filter((pr) => pr.some((n) => include.includes(n))).map(([a, b]) => (
            <span key={'s' + a + b} className="muted small">On days they both work, {a} and {b} get the same kind of shift.</span>
          ))}
        </div>
      )}
      {mode === 'redo' && (
        <div className="note">
          This replaces the shifts of everyone in the equal share from today on, including changes you made by hand and approved swaps or pickups.
          Anyone switched off under "Also schedule", past days and closed days stay as they are. Approved time off is still respected.
          {ctx.published && <> <b>This month is published, so staff will see the new schedule right away.</b></>}
        </div>
      )}
      {(() => {
        const [y, m] = month.split('-').map(Number)
        const first = `${month}-01`, last = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
        const n = (ctx.dayReqs || []).filter((r) => r.start_date <= last && r.end_date >= first).length
        return n ? <p className="small" style={{ margin: 0 }}><b>{n} schedule request{n > 1 ? 's' : ''}</b> for {monthName(month)} will be followed (Requests tab).</p> : null
      })()}
      <p className="small" style={{ margin: 0 }}>
        Every day gets at least one mid (when mids are set). If there aren't enough people, shifts are cut from the quietest days first:
        {' '}<b>{[...ctx.busyOrder].reverse().map((d) => DOW[d]).join(', ')}</b> (change this under Preferences → Busiest days).
      </p>
      <p className="muted small" style={{ margin: 0 }}>
        Works from today on. Follows everyone's days off and shift rules, never puts anyone on O1 or C10 who can't run
        those procedures, never gives anyone more than 5 days in a week, keeps at least {MIN_CLOSERS} closers, skips approved
        time off, and evens out shifts week by week,
        then across the month, and gives everyone at least one open each week. Jenny and Shaw are only scheduled when switched on above; otherwise schedule them by hand.
      </p>
      <div>
        <b>Slots to fill each day</b>
        <p className="muted small" style={{ margin: '2px 0 8px' }}>{pattern ? `Starting from ${source}. Change these when the season's staffing changes. Closes can't go below ${MIN_CLOSERS}.` : 'Loading…'}</p>
        {pattern && (
          <div className="pattern">
            <span /><b className="small">Opens (max {max.open})</b><b className="small">Mids (max {max.mid})</b><b className="small">Closes ({minOf('close')}–{max.close})</b>
            {DOWL.map((d, i) => (
              <Fragment key={d}>
                <span>{d}</span>
                {['open', 'mid', 'close'].map((k) => (
                  <input key={k} type="number" min={minOf(k)} max={max[k]} value={pattern[i][k] || 0} disabled={!max[k]}
                    onChange={(e) => set(i, k, e.target.value)} aria-label={`${d} ${k}s`} />
                ))}
              </Fragment>
            ))}
          </div>
        )}
      </div>
      {pattern && shown.length > 1 && (
        <div>
          <b>Which shifts to fill first</b>
          <p className="muted small" style={{ margin: '2px 0 8px' }}>When there aren't enough people for a day, the top of this list is filled first and the bottom is left empty. It follows the numbers above and is saved for next time.</p>
          <ol className="busylist rulelist">
            {shown.map((k, i) => (
              <li key={k}>
                <span className="bn">{i + 1}</span>
                <span className="bd">{names[k]}</span>
                <span />
                <button type="button" className="mv" aria-label={`Move ${names[k]} up`} disabled={i === 0} onClick={() => moveSlot(k, -1)}>↑</button>
                <button type="button" className="mv" aria-label={`Move ${names[k]} down`} disabled={i === shown.length - 1} onClick={() => moveSlot(k, 1)}>↓</button>
              </li>
            ))}
          </ol>
          {slotOrder.join() !== ctx.slotOrder.join() && <button type="button" className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => setSlotOrder(ctx.slotOrder)}>Undo order change</button>}
        </div>
      )}
    </Modal>
  )
}

// A manager records a request ahead of time: days off, or only opens / only closes, for a date or range.
export function DayRequestDialog({ ctx, onClose }) {
  const T = todayIso()
  const [who, setWho] = useState('')
  const [k, setK] = useState('off')
  const [from, setFrom] = useState(T)
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')
  // 'dates' = certain dates (day_requests); 'weekly' = every week on chosen weekdays, saved to the
  // person's standing rules (days off, shifts by weekday, always works).
  const [often, setOften] = useState('dates')
  const [wdays, setWdays] = useState([])
  const [always, setAlways] = useState(false)
  const hasMids = ctx.types.some((t) => t.kind === 'mid')
  const toggleW = (d) => setWdays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d].sort()))
  const ORDER = [1, 2, 3, 4, 5, 6, 0] // Monday first
  return (
    <Modal title="Add a schedule request" submitLabel={often === 'weekly' ? 'Add weekly request' : 'Add request'} onClose={onClose} onSubmit={async () => {
      if (!who) throw new Error('Pick who it is for')
      if (often === 'weekly') {
        const p = ctx.allStaff.find((s) => s.name === who)
        if (!p) throw new Error('Person not found')
        if (!wdays.length) throw new Error('Pick at least one day')
        const ns = { ...(p.no_shifts || {}) }
        let daysOff = [...(p.days_off || [])], workDays = [...(p.work_days || [])]
        for (const d of wdays) {
          if (k === 'off') {
            if (!daysOff.includes(d)) daysOff.push(d)
            workDays = workDays.filter((x) => x !== d); delete ns[d]
          } else {
            daysOff = daysOff.filter((x) => x !== d)
            if (k === 'any') delete ns[d]; else ns[d] = ['open', 'mid', 'close'].filter((x) => x !== k)
            if (always && !workDays.includes(d)) workDays.push(d)
          }
        }
        await must(supabase.from('staff').update({ days_off: daysOff.sort(), work_days: workDays.sort(), no_shifts: ns }).eq('id', p.id))
        ctx.toast(`Saved to ${who}'s weekly rules. Fill draft follows it every week; remove it under Requests → Every week.`); ctx.reload()
        return
      }
      if (k === 'mid' || k === 'any') throw new Error('For certain dates, pick days off, opens only or closes only')
      if (!from) throw new Error('Pick a date')
      const end = to || from
      if (end < from) throw new Error('The end date is before the start date')
      await must(supabase.from('day_requests').insert({ staff_name: who, kind: k, start_date: from, end_date: end, note: note.trim() }))
      ctx.toast('Request added. Fill draft will follow it.'); ctx.reload()
    }}>
      <label className="f">Who
        <select value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">Choose a person…</option>
          {ctx.gridStaff.map((n) => <option key={n}>{n}</option>)}
        </select>
      </label>
      <div className="f" role="radiogroup" aria-label="How often">
        <span style={{ fontWeight: 600, fontSize: 15 }}>How often</span>
        <div className="row-flex" style={{ gap: 16 }}>
          <label className="check"><input type="radio" name="often" checked={often === 'dates'} onChange={() => { setOften('dates'); if (k === 'mid' || k === 'any') setK('open') }} /> Certain dates</label>
          <label className="check"><input type="radio" name="often" checked={often === 'weekly'} onChange={() => setOften('weekly')} /> Every week</label>
        </div>
      </div>
      <label className="f">What they asked for
        <select value={k} onChange={(e) => setK(e.target.value)}>
          <option value="off">{often === 'weekly' ? 'Day off' : 'Days off'}</option>
          <option value="open">Opens only</option>
          <option value="close">Closes only</option>
          {often === 'weekly' && hasMids && <option value="mid">Mids only</option>}
          {often === 'weekly' && <option value="any">Any shift (to use with "always works")</option>}
        </select>
      </label>
      {often === 'weekly' ? <>
        <div className="f" role="group" aria-label="Which days">
          <span style={{ fontWeight: 600, fontSize: 15 }}>On</span>
          <div className="days-pick">
            {ORDER.map((i) => <label key={i}><input type="checkbox" checked={wdays.includes(i)} onChange={() => toggleW(i)} aria-label={DOWL[i]} />{DOW[i]}</label>)}
          </div>
        </div>
        {k !== 'off' && <label className="check"><input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} /> Always works {wdays.length ? wdays.map((d) => DOWL[d] + 's').join(' and ') : 'these days'} (unless they ask for the day off)</label>}
        <p className="muted small" style={{ margin: 0 }}>
          {who && k !== 'off' && wdays.length ? (() => {
            const ds = wdays.map((d) => DOWL[d] + 's').join(' and ')
            const verb = { open: 'opens', close: 'closes', mid: 'works a mid', any: 'works' }[k]
            const what = { open: 'an open', close: 'a close', mid: 'a mid' }[k]
            return always ? `${who} ${verb} every ${ds.replace(/s( and |$)/g, '$1')}. ` : k === 'any' ? '' : `When ${who} works on ${ds}, it's ${what}. `
          })() : ''}
          Repeats every week with no end date. Saved to their scheduling rules (also under Preferences → People).
        </p>
      </> : <>
        <div className="row-flex">
          <label className="f" style={{ flex: 1 }}>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="f" style={{ flex: 1 }}>To (optional)<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <p className="muted small" style={{ margin: 0 }}>Leave "To" empty for a single day. For a week off, pick the first and last day.</p>
        <label className="f">Note (optional)<input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Family trip" /></label>
      </>}
    </Modal>
  )
}

// A manager adds a rule between two people: opposite shifts, and/or never both off.
export function PairDialog({ ctx, onClose }) {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [shiftRule, setShiftRule] = useState('opposite') // 'opposite' | 'same' | ''
  const [cover, setCover] = useState(true)
  const names = ctx.gridStaff
  return (
    <Modal title="Add a pair rule" submitLabel="Add rule" onClose={onClose} onSubmit={async () => {
      if (!a || !b) throw new Error('Pick two people')
      if (a === b) throw new Error('Pick two different people')
      if (!shiftRule && !cover) throw new Error('Pick at least one rule')
      if (!ctx.pairRules) throw new Error('Run supabase/pairs.sql (after schema.sql) once before adding pair rules')
      const samePair = (r) => [r.person_a, r.person_b].sort().join() === [a, b].sort().join()
      const clash = shiftRule && ctx.pairRules.find((r) => samePair(r) && (r.kind === 'opposite' || r.kind === 'same') && r.kind !== shiftRule)
      if (clash) throw new Error(`${a} and ${b} already have "${clash.kind === 'same' ? 'Same shifts' : 'Opposite shifts'}". Remove it first (× on its tag).`)
      const rows = [shiftRule, cover && 'cover'].filter(Boolean)
        .filter((k) => !ctx.pairRules.some((r) => r.kind === k && [r.person_a, r.person_b].sort().join() === [a, b].sort().join()))
        .map((k) => ({ person_a: a, person_b: b, kind: k }))
      if (rows.length) await must(supabase.from('pair_rules').insert(rows))
      ctx.toast(rows.length ? 'Pair rule added. Fill draft will follow it.' : 'That rule is already set'); ctx.reload()
    }}>
      <div className="row-flex">
        <label className="f" style={{ flex: 1 }}>Person
          <select value={a} onChange={(e) => setA(e.target.value)}><option value="">Choose…</option>{names.map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        <label className="f" style={{ flex: 1 }}>and
          <select value={b} onChange={(e) => setB(e.target.value)}><option value="">Choose…</option>{names.filter((n) => n !== a).map((n) => <option key={n}>{n}</option>)}</select>
        </label>
      </div>
      <div className="f" role="radiogroup" aria-label="Shift type on days both work">
        <span style={{ fontWeight: 600, fontSize: 15 }}>On days they both work</span>
        <label className="check"><input type="radio" name="pairshift" checked={shiftRule === 'opposite'} onChange={() => setShiftRule('opposite')} /> Opposite shifts: one opens, the other closes</label>
        <label className="check"><input type="radio" name="pairshift" checked={shiftRule === 'same'} onChange={() => setShiftRule('same')} /> Same shifts: both open, both close, or both mid</label>
        <label className="check"><input type="radio" name="pairshift" checked={shiftRule === ''} onChange={() => setShiftRule('')} /> No rule about shift type</label>
      </div>
      <label className="check"><input type="checkbox" checked={cover} onChange={(e) => setCover(e.target.checked)} /> Never both off on the same day (except a day both always have off)</label>
    </Modal>
  )
}

// Set the same weekly mix (e.g. 2 opens, 1 mid, 2 closes) for several people at once. Starts with everyone
// in the equal share who doesn't have a mix yet. 0 / 0 / 0 removes the mix from the people ticked.
export function MixDialog({ ctx, onClose }) {
  const people = ctx.allStaff.filter((p) => p.active && p.on_schedule)
  const [pick, setPick] = useState(people.filter((p) => p.equal_share !== false && !p.week_mix).map((p) => p.name))
  const [mix, setMix] = useState({ open: 2, mid: 1, close: 2 })
  const total = mix.open + mix.mid + mix.close
  const toggle = (n) => setPick((x) => (x.includes(n) ? x.filter((y) => y !== n) : [...x, n]))
  const setN = (k, v) => setMix((m) => ({ ...m, [k]: Math.max(0, Math.min(5, +v || 0)) }))
  const tag = (p) => (p.week_mix ? `${p.week_mix.open}O/${p.week_mix.mid}M/${p.week_mix.close}C now` : p.equal_share === false ? 'scheduled by hand' : '')
  return (
    <Modal title="Shifts each week" submitLabel={total ? `Set for ${pick.length} ${pick.length === 1 ? 'person' : 'people'}` : `Remove for ${pick.length}`} onClose={onClose} onSubmit={async () => {
      if (!pick.length) throw new Error('Tick at least one person')
      if (total > 5) throw new Error('A week can have at most 5 shifts')
      for (const n of pick) {
        const p = people.find((x) => x.name === n)
        // Keep each person's own close days (e.g. Jeremy's) when only the counts change.
        const keep = p.week_mix ? { close_days: p.week_mix.close_days || [], close_pref: p.week_mix.close_pref || [] } : { close_days: [], close_pref: [] }
        try { await must(supabase.from('staff').update({ week_mix: total ? { ...mix, ...keep } : null }).eq('id', p.id)) }
        catch (e) { throw new Error(/week_mix/.test(e.message) ? 'Run supabase/week-mix.sql in Supabase first.' : e.message) }
      }
      ctx.toast(total ? `Saved: ${pick.length} ${pick.length === 1 ? 'person' : 'people'} get ${mix.open} opens, ${mix.mid} mid${mix.mid === 1 ? '' : 's'}, ${mix.close} closes each week.` : 'Removed.'); ctx.reload()
    }}>
      <div className="row-flex" style={{ gap: 10 }}>
        {[['open', 'Opens'], ['mid', 'Mids'], ['close', 'Closes']].map(([k, t]) => (
          <label key={k} className="small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{t}
            <input type="number" min={0} max={5} style={{ width: 56 }} value={mix[k]} onChange={(e) => setN(k, e.target.value)} aria-label={`${t} each week`} /></label>
        ))}
        <span className="muted small">= {total} days a week</span>
      </div>
      <div className="f" role="group" aria-label="Who">
        <span style={{ fontWeight: 600, fontSize: 15 }}>For</span>
        <div className="days-pick">
          {people.map((p) => <label key={p.name}><input type="checkbox" checked={pick.includes(p.name)} onChange={() => toggle(p.name)} />{p.name}{tag(p) && <span className="muted small">&nbsp;· {tag(p)}</span>}</label>)}
        </div>
      </div>
      <p className="muted small" style={{ margin: 0 }}>Each person can still be changed on their own (tap their name). Set 0 / 0 / 0 to remove the weekly mix from the people ticked.</p>
    </Modal>
  )
}
