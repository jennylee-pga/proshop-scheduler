// Date and shift helpers shared by every view.

export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const DOWL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const pd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const todayIso = () => iso(new Date())

export function fmt(s, long) {
  const d = pd(s)
  return long
    ? `${DOWL[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}`
    : `${DOW[d.getDay()]} ${MON[d.getMonth()].slice(0, 3)} ${d.getDate()}`
}
export function monthName(m) {
  if (!m) return ''
  const [y, mo] = m.split('-')
  return `${MON[+mo - 1]} ${y}`
}

export const kind = (l) => (/^open/i.test(l || '') ? 'open' : /^mid/i.test(l || '') ? 'mid' : /^close/i.test(l || '') ? 'close' : 'off')
export const KINDS = ['open', 'mid', 'close']
export const KIND_NAME = { open: 'Open', mid: 'Mid', close: 'Close' }
export const working = (l) => kind(l) !== 'off'
export const slotNum = (l) => +((/\d+/.exec(l || '') || [99])[0])
export const code = (l) => (!working(l) ? '·' : { open: 'O', mid: 'M', close: 'C' }[kind(l)] + ((/\d+/.exec(l) || [''])[0]))

// Shift types in the order of the day: opens, then mids, then closes.
// The duty that comes with a shift, e.g. "Opening procedure" for Open 1.
export const leadOf = (types, l) => (types || []).find((t) => t.label === l)?.lead || ''

export const byDay = (types) => [...types].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || (a.sort || 0) - (b.sort || 0))

// Stations are switched off for now: shifts just show their number (O1, C6), which also sets lunch order.
// The station data stays in the database; set this to true to bring stations back everywhere.
export const SHOW_STATIONS = false

// Where a shift works before and after lunch on a given day (a one-day change wins over the default).
export function stationOf(types, d, l) {
  if (!SHOW_STATIONS) return { am: '', pm: '' }
  const o = (d?.stations || {})[l]
  const t = types.find((x) => x.label === l)
  return { am: o?.am ?? t?.station_am ?? '', pm: o?.pm ?? t?.station_pm ?? '' }
}
export const stationText = (s) => (s.am && s.pm && s.am !== s.pm ? `${s.am} → ${s.pm}` : s.am || s.pm || '')
// Every station named in the shift types, in order of first appearance through the day.
export function stationList(types) {
  if (!SHOW_STATIONS) return []
  const out = []
  for (const t of byDay(types)) for (const s of [t.station_am, t.station_pm]) if (s && !out.includes(s)) out.push(s)
  return out
}

// Look up start, end and lunch for a shift label like "Open 3".
// Shift times for a month: each slot takes the times saved for the latest month on or before it
// (shift_times table), or its original times in shift_types when there are none.
export function timesSource(changes, month) {
  return [...new Set((changes || []).map((r) => r.from_month))].filter((m) => m <= month).sort().pop() || null
}
export function typesFor(types, changes, month) {
  const src = month && timesSource(changes, month)
  if (!src) return types
  const rows = Object.fromEntries(changes.filter((r) => r.from_month === src).map((r) => [r.label, r]))
  return types.map((t) => (rows[t.label] ? { ...t, start_time: rows[t.label].start_time, end_time: rows[t.label].end_time, lunch: rows[t.label].lunch } : t))
}

// Event leads on a day: d.event_leads = { "Ladies Ball Toss": "Abbie" }. Only events still on the day count.
export function eventLeads(d) {
  const ev = d?.events || [], m = d?.event_leads || {}
  const out = {}
  for (const e of ev) if (m[e]) (out[m[e]] = out[m[e]] || []).push(e)
  return out // { Abbie: ["Ladies Ball Toss"] }
}
// "Ladies Ball Toss (lead: Abbie) · Men's Ball Toss" for plain-text places (Excel, calendar).
export const eventsText = (d, sep = ' · ') => (d?.events || []).map((e) => (d.event_leads || {})[e] ? `${e} (lead: ${d.event_leads[e]})` : e).join(sep)

export function info(types, l) {
  const t = types.find((x) => x.label === l)
  if (t) return { label: l, kind: t.kind, start: t.start_time, end: t.end_time, lunch: t.lunch }
  const g = types.find((x) => x.kind === kind(l))
  return { label: l, kind: kind(l), start: g?.start_time || '', end: g?.end_time || '', lunch: '' }
}
export const mins = (t) => {
  const m = /(\d+):(\d+)\s*(AM|PM)/i.exec(t || '')
  if (!m) return null
  let h = +m[1] % 12
  if (/pm/i.test(m[3])) h += 12
  return h * 60 + +m[2]
}
export const hours = (types, l) => {
  const i = info(types, l), a = mins(i.start), b = mins(i.end)
  return a == null || b == null ? 0 : (b - a) / 60
}
// "9:00 AM" -> "9:00". All shifts are daytime, so lists can drop AM/PM.
export const clock = (t) => String(t || '').replace(/\s*(AM|PM)/i, '')
export const short = (t) => String(t || '').replace(':00', '').replace(/\s*(AM|PM)/i, (m, p) => p.toLowerCase()[0])
export const span = (types, l) => { const i = info(types, l); return i.start ? `${short(i.start)}–${short(i.end)}` : '' }
export const hasShifts = (d) => Object.keys(d.shifts || {}).length > 0

// Problems on a day: double-booked slots, shifts without a number, shifts needing cover.
export function issues(d) {
  const out = []
  if (d.closed) return out
  const seen = {}
  for (const [n, l] of Object.entries(d.shifts || {})) {
    if (!working(l)) continue
    if (!/\d/.test(l)) { out.push({ t: 'num', msg: `${n}'s shift is just “${l}” with no slot number, so there's no lunch time`, who: [n] }); continue }
    ;(seen[l] = seen[l] || []).push(n)
  }
  for (const [l, ns] of Object.entries(seen)) if (ns.length > 1) out.push({ t: 'dup', msg: `${l} is double-booked: ${ns.join(' and ')}`, who: ns, slot: l })
  for (const u of d.unfilled || []) out.push({ t: 'open', msg: `${u} needs someone to cover it`, slot: u })
  return out
}

export function icsText(days, types, me) {
  const t = (m) => String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0') + '00'
  const e = (s) => String(s).replace(/[\\,;]/g, '\\$&')
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pro Shop Schedule//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Pro Shop shifts']
  for (const d of days) {
    const l = (d.shifts || {})[me]
    if (!working(l)) continue
    const i = info(types, l), a = mins(i.start), b = mins(i.end)
    if (a == null || b == null) continue
    const ds = d.date.replace(/-/g, '')
    L.push('BEGIN:VEVENT', `UID:${ds}-${me.replace(/\W/g, '')}@proshop-schedule`, `DTSTAMP:${now}`,
      `DTSTART:${ds}T${t(a)}`, `DTEND:${ds}T${t(b)}`, `SUMMARY:${e(l)} shift`,
      `DESCRIPTION:${e([stationText(stationOf(types, d, l)), i.lunch && 'Lunch ' + i.lunch].filter(Boolean).join(' · '))}${(d.events || []).length ? e(' · ' + d.events.join(', ')) : ''}`, 'END:VEVENT')
  }
  L.push('END:VCALENDAR')
  return L.join('\r\n')
}

// The whole month as one calendar file: one event per person per shift, titled with their name
// and timed from the shift type (e.g. Open 1 = 6:00 AM to 2:00 PM). Events and closures are all-day.
export function monthIcsText(days, types, names, month) {
  const t = (m) => String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0') + '00'
  const e = (s) => String(s).replace(/[\\,;]/g, '\\$&').replace(/\n/g, '\\n')
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const next = (ds) => { const d = pd(ds); d.setDate(d.getDate() + 1); return iso(d).replace(/-/g, '') }
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pro Shop Schedule//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${e('Pro Shop Schedule · ' + monthName(month))}`]
  for (const d of days) {
    const ds = d.date.replace(/-/g, '')
    const allDay = [...(d.events || [])]
    if (d.closed || !hasShifts(d)) allDay.unshift(d.banner || 'Closed')
    allDay.forEach((title, k) => L.push('BEGIN:VEVENT', `UID:${ds}-event${k}@proshop-schedule`, `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${ds}`, `DTEND;VALUE=DATE:${next(d.date)}`, `SUMMARY:${e(title)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT'))
    if (d.closed) continue
    for (const n of names) {
      const l = (d.shifts || {})[n]
      if (!working(l)) continue
      const i = info(types, l), a = mins(i.start), b = mins(i.end)
      if (a == null || b == null) continue
      L.push('BEGIN:VEVENT', `UID:${ds}-${n.replace(/\W/g, '')}@proshop-schedule`, `DTSTAMP:${now}`,
        `DTSTART:${ds}T${t(a)}`, `DTEND:${ds}T${t(b)}`, `SUMMARY:${e(n)}`,
        `DESCRIPTION:${e([l, stationText(stationOf(types, d, l)), i.lunch && 'Lunch ' + i.lunch].filter(Boolean).join(' · '))}`, 'END:VEVENT')
    }
  }
  L.push('END:VCALENDAR')
  return L.join('\r\n')
}

export function copyText(days, types, me) {
  return days.filter((d) => working((d.shifts || {})[me])).map((d) => {
    const l = d.shifts[me], i = info(types, l), st = stationText(stationOf(types, d, l))
    return `${fmt(d.date)}: ${l}, ${i.start}–${i.end}${i.lunch ? ` (lunch ${i.lunch})` : ''}${st ? ` · ${st}` : ''}`
  }).join('\n')
}

export function downloadFile(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
