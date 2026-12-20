// Scheduling rules, fairness counts and the "Fill draft" helper. No network calls here.
import { DOW, DOWL, SHOW_STATIONS, code, fmt, hasShifts, info, iso, kind, leadOf, pd, slotNum, stationOf, working } from './schedule.js'

export const MIN_CLOSERS = 4
export const MIN_MIDS = 1 // when a day calls for mids, it always gets at least one
// Weekdays from busiest to quietest (0 = Sunday). Shortages come from the quietest days first.
// Managers change this in the app (Preferences > Busiest days).
export const DEFAULT_BUSY_ORDER = [6, 5, 0, 4, 1, 2, 3] // Sat, Fri, Sun, Thu, Mon, Tue, Wed
// Which rule wins when two can't both be met (managers change this in Preferences > When rules clash).
//   cover     = a pair is never both off the same day (pair rule "Never both off")
//   work_days = people work their "Always works" days (e.g. Shaw and Jenny on Fridays and Saturdays)
export const DEFAULT_RULE_ORDER = ['cover', 'work_days']
export const RULE_NAMES = { cover: 'Never both off (pair rules)', work_days: 'Always works days' }
// Which shifts to keep when a day can't be fully staffed (managers change this in Preferences >
// Which shifts to fill first). Top = filled first; shortages come from the bottom.
export const MIN_OPENS = 4
export const DEFAULT_SLOT_ORDER = ['close_min', 'mid_min', 'open_min', 'mid_extra', 'open_extra', 'close_extra']
export const SLOT_NAMES = { close_min: '4 closers', mid_min: '1 mid', open_min: '4 opens', mid_extra: '2nd mid', open_extra: '5th open', close_extra: '5th closer' }
// A saved order, cleaned up: the older single "extra" item becomes "extra opens" then "extra closes",
// unknown items are dropped and missing ones are added at the end.
export function slotOrderFrom(v) {
  if (!Array.isArray(v)) return DEFAULT_SLOT_ORDER
  const out = v.flatMap((k) => (k === 'extra' ? ['open_extra', 'close_extra'] : [k])).filter((k, i, a) => SLOT_NAMES[k] && a.indexOf(k) === i)
  return [...out, ...DEFAULT_SLOT_ORDER.filter((k) => !out.includes(k))]
}
// The list's wording for the counts chosen in the Fill dialog (pattern = 7 weekdays of { open, mid, close }).
// Items with nothing to fill are null. Adds the weekdays when only some days have that many.
export function slotNames(pattern) {
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const out = {}
  const tiers = { close: [MIN_CLOSERS, 'closer', 'closers'], mid: [MIN_MIDS, 'mid', 'mids'], open: [MIN_OPENS, 'open', 'opens'] }
  const nth = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th')
  const which = (test) => { const d = DAYS.filter((_, i) => test(pattern[i] || {})); return d.length === 7 ? '' : ` (${d.join(', ')})` }
  for (const [k, [base, one, many]] of Object.entries(tiers)) {
    const counts = pattern.map((x) => (x || {})[k] || 0), hi = Math.max(0, ...counts)
    const core = Math.min(base, hi)
    out[`${k}_min`] = core ? `${core === 1 ? `1 ${one}` : `${core} ${many}`}${which((x) => (x[k] || 0) >= 1)}` : null
    out[`${k}_extra`] = hi > base ? `${hi === base + 1 ? `${nth(base + 1)} ${one}` : `${nth(base + 1)}–${nth(hi)} ${many}`}${which((x) => (x[k] || 0) > base)}` : null
  }
  return out
}
// Which priority group the next shift of a kind falls in. idx = how many of that kind the day already has.
export function slotGroup(k, idx) {
  if (k === 'close') return idx < MIN_CLOSERS ? 'close_min' : 'close_extra'
  if (k === 'mid') return idx < MIN_MIDS ? 'mid_min' : 'mid_extra'
  if (k === 'open') return idx < MIN_OPENS ? 'open_min' : 'open_extra'
  return 'open_extra'
}
const KIND_WORD = { open: 'opens', mid: 'mids', close: 'closes' }
const KINDS3 = ['open', 'mid', 'close']
const cap = (s) => s[0].toUpperCase() + s.slice(1)
// The shifts someone may work on a weekday, from no_shifts (e.g. { "1": ["mid", "close"] } = opens only on Mondays).
const allowedOn = (p, d) => KINDS3.filter((k) => !((p.no_shifts || {})[d] || []).includes(k))
// "Opens only on Mondays", "Opens or mids on Mondays" (= no closes) — whichever reads simpler.
function dayShiftPhrase(p, d) {
  const ok = allowedOn(p, d)
  if (ok.length === 3) return ''
  if (ok.length === 1) return `${cap(KIND_WORD[ok[0]])} only on ${DOWL[d]}s`
  const no = KINDS3.filter((k) => !ok.includes(k))
  return `No ${no.map((k) => KIND_WORD[k]).join(' or ')} on ${DOWL[d]}s`
}
// Someone's standing weekly requests, one line each, with the change that removes it.
// Used on the Requests tab ("Every week") so they can be seen and removed in one place.
export function weeklyItems(p) {
  const out = []
  const ns = p.no_shifts || {}, wd = p.work_days || []
  if (mixOf(p)) {
    const m = mixOf(p), c = closeDaysText(m)
    out.push({ key: 'mix', text: `Each week: ${mixText(m)}${c ? `; ${c}` : ''}`, patch: { week_mix: null } })
  }
  if (p.shift_kind && p.shift_kind !== 'any' && !(mixOf(p) && p.shift_kind === 'prefer_open')) {
    out.push({ key: 'kind', text: { open: 'Opens only, every day', close: 'Closes only, every day', prefer_open: 'Opens preferred (closes only when needed)' }[p.shift_kind] || p.shift_kind, patch: { shift_kind: 'any' } })
  }
  for (const d of [...(p.days_off || [])].sort()) out.push({ key: `off${d}`, d, text: `Off every ${DOWL[d]}`, patch: { days_off: (p.days_off || []).filter((x) => x !== d) } })
  const days = [...new Set([...wd, ...Object.keys(ns).filter((d) => (ns[d] || []).length).map(Number)])].sort()
  for (const d of days) {
    const shift = dayShiftPhrase(p, d), always = wd.includes(d)
    const ok = allowedOn(p, d)
    const text = always
      ? (ok.length === 1 ? `${cap(KIND_WORD[ok[0]])} every ${DOWL[d]}` : `Works every ${DOWL[d]}${shift ? ` (${shift.replace(/ on \w+$/, '').toLowerCase()})` : ''}`)
      : shift
    const rest = { ...ns }; delete rest[d]
    out.push({ key: `day${d}`, d, text, patch: { work_days: wd.filter((x) => x !== d), no_shifts: rest } })
  }
  return out
}
export const MAX_AT_LUNCH = 2
export const MAX_DAYS_PER_WEEK = 5 // nobody works more than 5 days in a Monday–Sunday week
// Pair rules are set by managers in the app (pair_rules table). These are used until pairs.sql is run.
//   cover    = never both off on the same day, except a day both always have off (e.g. Sundays)
//   opposite = on days both work, one opens and the other closes
//   same     = on days both work, the same kind of shift (both open, both close or both mid)
export const DEFAULT_PAIRS = { cover: [['Jeremy', 'Abelino'], ['Shaw', 'Jenny']], opposite: [['Shaw', 'Jenny']], same: [] }
export function pairsFrom(rows) {
  if (!rows) return DEFAULT_PAIRS
  const out = { cover: [], opposite: [], same: [] }
  for (const r of rows) if (out[r.kind]) out[r.kind].push([r.person_a, r.person_b])
  return out
}

// Short tag for a column header, e.g. "Opens · Sun off".
export function ruleTag(p) {
  if (!p) return ''
  const t = []
  if (p.shift_kind === 'open') t.push('Opens')
  if (p.shift_kind === 'close') t.push('Closes')
  if (mixOf(p)) { const m = mixOf(p); t.push(`${m.open}O/${m.mid}M/${m.close}C a wk`) }
  else if (p.shift_kind === 'prefer_open') t.push('Opens*')
  if (p.can_lead === false) t.push('No O1/C10')
  for (const [d, ks] of Object.entries(p.no_shifts || {})) {
    if (!ks.length) continue
    const ok = allowedOn(p, d)
    t.push(ok.length === 1 ? `${DOW[d]} ${KIND_WORD[ok[0]]}` : `No ${ks.map((k) => KIND_WORD[k]).join('/')} ${DOW[d]}`)
  }
  if (SHOW_STATIONS && (p.stations || []).length) t.push(p.stations.join('/'))
  if ((p.days_off || []).length) t.push([...p.days_off].sort().map((d) => DOW[d]).join('/') + ' off')
  if ((p.work_days || []).length) t.push([...p.work_days].sort().map((d) => DOW[d]).join('/') + ' on')
  return t.join(' · ')
}

// Days people can't work, as a Set of "date|name": approved time-off requests plus schedule requests
// entered by a manager. The Set also carries .want: a Map of "date|name" -> 'open' | 'close'.
export function approvedOff(reqs, dayReqs) {
  const off = new Set((reqs || []).filter((r) => r.type === 'timeoff' && r.status === 'approved').map((r) => `${r.date}|${r.from_staff}`))
  off.want = new Map()
  // Shifts that came from an approved swap or pickup, as "date|name".
  off.granted = new Set((reqs || []).filter((r) => r.status === 'approved' && (r.type === 'swap' || r.type === 'pickup'))
    .flatMap((r) => [`${r.date}|${r.from_staff}`, ...(r.type === 'swap' && r.to_staff ? [`${r.date}|${r.to_staff}`] : [])]))
  for (const r of dayReqs || []) {
    const d = pd(r.start_date), end = r.end_date || r.start_date
    for (let i = 0; i < 400 && iso(d) <= end; i++, d.setDate(d.getDate() + 1)) {
      const k = `${iso(d)}|${r.staff_name}`
      if (r.kind === 'off') off.add(k); else off.want.set(k, r.kind)
    }
  }
  return off
}

// A person's set mix of shifts each Monday–Sunday week, e.g. Jeremy: 3 opens, 1 mid, 1 close.
// staff.week_mix = { open: 3, mid: 1, close: 1, close_days: [2, 3, 1], close_pref: [2, 3] }
// close_days = the only weekdays they close on (empty = any); close_pref = the ones they'd rather.
// People on a mix with 2+ opens and no close-day limits can be given one extra close in a week that
// needs it (an open becomes a close: 2 opens, 1 mid, 2 closes -> 1 open, 1 mid, 3 closes).
export const canTopUp = (m) => !!m && m.open >= 2 && !m.close_days.length

export function mixOf(p) {
  const m = p?.week_mix
  if (!m || typeof m !== 'object') return null
  const n = (x) => Math.max(0, Math.min(7, +x || 0))
  const out = { open: n(m.open), mid: n(m.mid), close: n(m.close), close_days: Array.isArray(m.close_days) ? m.close_days.map(Number) : [], close_pref: Array.isArray(m.close_pref) ? m.close_pref.map(Number) : [] }
  return out.open + out.mid + out.close > 0 ? out : null
}
export const mixText = (m) => [m.open && `${m.open} open${m.open > 1 ? 's' : ''}`, m.mid && `${m.mid} mid${m.mid > 1 ? 's' : ''}`, m.close && `${m.close} close${m.close > 1 ? 's' : ''}`].filter(Boolean).join(', ')
function closeDaysText(m) {
  if (!m.close_days.length && !m.close_pref.length) return ''
  const pref = m.close_pref.filter((d) => !m.close_days.length || m.close_days.includes(d))
  const others = m.close_days.filter((d) => !pref.includes(d))
  const names = (xs) => xs.map((d) => DOW[d]).join(' or ')
  return pref.length ? `closes ${names(pref)}${others.length ? ` (${names(others)} if needed)` : ''}` : `closes ${names(others)} only`
}

// Reasons a person shouldn't work this label on this day. Empty array = fine.
// st = the shift's stations that day ({ am, pm }), to check people limited to certain stations.
// types = shift types, to check lead shifts (Open 1 runs opening, Close 10 runs closing).
export function ruleBreaks(p, date, label, off, st, types) {
  if (!p || !working(label)) return []
  const out = []
  const dow = pd(date).getDay()
  if ((p.days_off || []).includes(dow)) out.push(`${p.name} has ${DOWL[dow]}s off`)
  if (p.shift_kind === 'open' && kind(label) !== 'open') out.push(`${p.name} works opens only`)
  // 'prefer_open' isn't checked here: a close is allowed when needed (see the weekly-open step in fillDraft).
  if (p.shift_kind === 'close' && kind(label) !== 'close') out.push(`${p.name} works closes only`)
  const noToday = (p.no_shifts || {})[dow] || []
  if (noToday.includes(kind(label))) out.push(`${p.name} can't work ${KIND_WORD[kind(label)]} on ${DOWL[dow]}s`)
  if (off?.has(`${date}|${p.name}`)) out.push(`${p.name} asked for this day off`)
  const want = off?.want?.get(`${date}|${p.name}`)
  if (want && working(label) && kind(label) !== want) out.push(`${p.name} asked for ${want === 'open' ? 'an open' : 'a close'} this day`)
  const mx = mixOf(p)
  if (mx && kind(label) === 'close' && mx.close_days.length && !mx.close_days.includes(dow)) out.push(`${p.name} only closes on ${mx.close_days.map((d) => DOWL[d] + 's').join(' or ')}`)
  const lead = leadOf(types, label)
  if (lead && p.can_lead === false) out.push(`${p.name} doesn't run the ${lead.toLowerCase()} (${label})`)
  const ok = p.stations || []
  if (SHOW_STATIONS && ok.length && st && [st.am, st.pm].some((s) => s && !ok.includes(s))) out.push(`${p.name} only works ${ok.join(' or ')}`)
  return out
}

// Rule problems on one day, in the same shape as issues() in schedule.js:
// personal rules, too few closers, and too many people at lunch at the same time.
export function ruleIssues(d, byName, off, types, pairs = DEFAULT_PAIRS) {
  if (d.closed || !hasShifts(d)) return []
  const out = Object.entries(d.shifts || {}).flatMap(([n, l]) =>
    ruleBreaks(byName[n], d.date, l, off, stationOf(types, d, l), types).map((msg) => ({ t: 'rule', msg: `${msg}, but is on ${l}`, who: [n] })))
  const ls = Object.entries(d.shifts).filter(([, l]) => working(l))
  if (!ls.length) return out
  const dow = pd(d.date).getDay()
  // People who always work this weekday (Shaw and Jenny on Fridays and Saturdays) unless they asked off.
  for (const [n, l] of Object.entries(d.shifts)) {
    const p = byName[n]
    if (p?.active && (p.work_days || []).includes(dow) && !working(l) && !off?.has(`${d.date}|${n}`)) {
      out.push({ t: 'workday', msg: `${n} always works ${DOWL[dow]}s, but is off`, who: [n] })
    }
  }
  for (const [a, b] of pairs.cover) {
    const pa = byName[a], pb = byName[b]
    if (!pa?.active || !pb?.active || !(a in d.shifts) || !(b in d.shifts)) continue
    const bothUsuallyOff = (pa.days_off || []).includes(dow) && (pb.days_off || []).includes(dow)
    if (!bothUsuallyOff && !working(d.shifts[a]) && !working(d.shifts[b])) out.push({ t: 'cover', msg: `${a} and ${b} are both off (one of them should work)`, who: [a, b] })
  }
  for (const [a, b] of pairs.opposite) {
    const ka = kind(d.shifts[a]), kb = kind(d.shifts[b])
    if (!byName[a]?.active || !byName[b]?.active || ka === 'off' || kb === 'off') continue
    if (!((ka === 'open' && kb === 'close') || (ka === 'close' && kb === 'open'))) out.push({ t: 'opposite', msg: `${a} and ${b} should be on opposite shifts (one opens, one closes)`, who: [a, b] })
  }
  for (const [a, b] of pairs.same || []) {
    const ka = kind(d.shifts[a]), kb = kind(d.shifts[b])
    if (!byName[a]?.active || !byName[b]?.active || ka === 'off' || kb === 'off') continue
    if (ka !== kb) out.push({ t: 'same', msg: `${a} and ${b} should be on the same kind of shift (${a} ${KIND_WORD[ka].slice(0, -1)}s, ${b} ${KIND_WORD[kb].slice(0, -1)}s)`, who: [a, b] })
  }
  const closers = ls.filter(([, l]) => kind(l) === 'close').length
  if (closers < MIN_CLOSERS) out.push({ t: 'closers', msg: `Only ${closers} closer${closers === 1 ? '' : 's'} (need at least ${MIN_CLOSERS})` })
  const lunch = {}
  for (const [n, l] of ls) { const t = info(types, l).lunch; if (t) (lunch[t] = lunch[t] || []).push(n) }
  for (const [t, ns] of Object.entries(lunch)) if (ns.length > MAX_AT_LUNCH) out.push({ t: 'lunch', msg: `${ns.length} people at lunch at ${t}: ${ns.join(', ')}`, who: ns })
  return out
}

// Weeks run Monday to Sunday. Key = the Monday's date.
export function weekKey(date) {
  const d = pd(date)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return iso(d)
}

// Shift counts per person, per week and for the month.
// lo/hi = the fair range for people in the equal share (everyone within one shift of the average).
export function fairness(days, people) {
  const share = people.filter((p) => p.equal_share !== false).map((p) => p.name)
  const tally = (ds) => {
    const counts = Object.fromEntries(people.map((p) => [p.name, 0]))
    // Opens, mids and closes per person, and in all, for the breakdowns on the grid.
    const kinds = Object.fromEntries(people.map((p) => [p.name, { open: 0, mid: 0, close: 0 }]))
    const totals = { open: 0, mid: 0, close: 0 }
    for (const d of ds) if (!d.closed) for (const [n, l] of Object.entries(d.shifts || {})) {
      if (n in counts && working(l)) { counts[n]++; const k = kind(l); if (k in totals) { kinds[n][k]++; totals[k]++ } }
    }
    const avg = share.length ? share.reduce((a, n) => a + counts[n], 0) / share.length : 0
    return { counts, kinds, totals, lo: Math.floor(avg), hi: Math.ceil(avg) }
  }
  const groups = []
  for (const d of days) {
    const k = weekKey(d.date)
    if (!groups.length || groups[groups.length - 1].key !== k) groups.push({ key: k, days: [] })
    groups[groups.length - 1].days.push(d)
  }
  const weeks = groups.map((g) => ({ key: g.key, last: g.days[g.days.length - 1].date, ...tally(g.days) }))
  const uneven = (t) => share.filter((n) => t.counts[n] < t.lo || t.counts[n] > t.hi)
  return { share, weeks, month: tally(days), uneven }
}

// Anyone working more than 5 days in a week. Listed on the last day of that week.
export function weekLimitIssues(days, names) {
  const by = {}
  for (const d of days) {
    if (d.closed) continue
    const k = weekKey(d.date)
    const w = (by[k] = by[k] || { last: d, n: {} })
    w.last = d
    for (const [n, l] of Object.entries(d.shifts || {})) if (working(l) && names.includes(n)) w.n[n] = (w.n[n] || 0) + 1
  }
  return Object.entries(by).flatMap(([k, w]) => Object.entries(w.n).filter(([, c]) => c > MAX_DAYS_PER_WEEK)
    .map(([n, c]) => ({ d: w.last, i: { t: 'week', msg: `${n} works ${c} days the week of ${fmt(k)} (max ${MAX_DAYS_PER_WEEK})`, who: [n] } })))
}

// Typical opens/closes per weekday in a set of days (most common count), for the Fill draft defaults.
export function patternFrom(days) {
  const seen = Array.from({ length: 7 }, () => ({}))
  for (const d of days) {
    if (d.closed || !hasShifts(d)) continue
    const ls = Object.values(d.shifts).filter(working)
    if (!ls.length) continue
    const k = ['open', 'mid', 'close'].map((x) => ls.filter((l) => kind(l) === x).length).join('/')
    const s = seen[pd(d.date).getDay()]
    s[k] = (s[k] || 0) + 1
  }
  return seen.map((s) => {
    const best = Object.entries(s).sort((a, b) => b[1] - a[1])[0]
    if (!best) return null
    const [o, m, c] = best[0].split('/').map(Number)
    return { open: o, mid: m, close: c }
  })
}

// Fill empty slots on future days. Never changes a cell that's already a shift.
// Only people in the equal share are placed; everyone else (e.g. Jenny, Shaw) is scheduled by hand.
// Picks whoever has the fewest shifts that week, then that month, then didn't work the day before.
// shuffle = break ties in a random order, so each regenerate gives a different (still fair) schedule.
// opposite = pairs of names who must work opposite shifts on days they both work (one opens, the other
// closes), e.g. [['Shaw', 'Jenny']]. They also aren't given mids, since a mid is neither.
function fillDraftOnce({ heavyPlan = null, days, staff, types, pattern, off, from, shuffle = false, opposite = DEFAULT_PAIRS.opposite, cover = DEFAULT_PAIRS.cover, same = [], busyOrder = DEFAULT_BUSY_ORDER, context = [], ruleOrder = DEFAULT_RULE_ORDER, slotOrder = DEFAULT_SLOT_ORDER }) {
  const coverFirst = ruleOrder.indexOf('cover') < ruleOrder.indexOf('work_days')
  const slotRank = (g) => { const i = slotOrder.indexOf(g); return i < 0 ? 99 : i }
  // context = days from the neighbouring month in the same Monday–Sunday weeks (e.g. Dec 28–31 when
  // filling January). They count toward the 5-day limit and the weekly open, but are never changed.
  const busyRank = (date) => { const i = busyOrder.indexOf(pd(date).getDay()); return i < 0 ? 7 : i }
  // Pair rules about the kind of shift: opposite (one opens, one closes; no mids) or same.
  const oppOf = {}, sameOf = {}
  const link = (map, [a, b]) => { (map[a] = map[a] || []).push(b); (map[b] = map[b] || []).push(a) }
  for (const pr of opposite) link(oppOf, pr)
  for (const pr of same) link(sameOf, pr)
  const OPP = { open: 'close', close: 'open' }
  const pairOk = (p, l, shifts) => {
    const k = kind(l)
    for (const m of oppOf[p.name] || []) {
      if (k === 'mid') return false
      const mk = kind(shifts[m])
      if (mk !== 'off' && OPP[mk] !== k) return false
    }
    for (const m of sameOf[p.name] || []) {
      const mk = kind(shifts[m])
      if (mk !== 'off' && mk !== k) return false
    }
    return true
  }
  const people = staff.filter((p) => p.active && p.on_schedule)
  // While filling, people who prefer opens are treated as opens-only. The weekly-open step at the end
  // may still give them a close, so everyone else gets an open each week.
  const strict = (p) => (p.shift_kind === 'prefer_open' ? { ...p, shift_kind: 'open' } : p)
  const loose = Object.fromEntries(people.map((p) => [p.name, p]))
  const pool = people.filter((p) => p.equal_share !== false).map(strict)
  const placed = new Set() // "date|name" cells this run filled in; only these can be traded later
  const rank = Object.fromEntries(pool.map((p, i) => [p.name, shuffle ? Math.random() : (p.sort ?? i)]))
  const labels = (k) => types.filter((t) => t.kind === k).sort((a, b) => (a.sort ?? slotNum(a.label)) - (b.sort ?? slotNum(b.label))).map((t) => t.label)
  const opens = labels('open'), mids = labels('mid'), closes = labels('close')

  const week = {}, month = {}
  const openWk = {} // "week|name" -> has an open that week
  const bump = (n, wk, l) => { month[n] = (month[n] || 0) + 1; week[wk + n] = (week[wk + n] || 0) + 1; if (kind(l) === 'open') openWk[wk + n] = true }
  for (const d of days) if (!d.closed) for (const [n, l] of Object.entries(d.shifts || {})) if (working(l)) bump(n, weekKey(d.date), l)
  const ctxDays = context.filter((c) => !days.some((d) => d.date === c.date))
  const ctxDates = new Set(ctxDays.map((c) => c.date))
  for (const c of ctxDays) if (!c.closed) for (const [n, l] of Object.entries(c.shifts || {})) {
    if (!working(l)) continue
    const wk = weekKey(c.date)
    week[wk + n] = (week[wk + n] || 0) + 1 // counts for the week only, not this month's totals
    if (kind(l) === 'open') openWk[wk + n] = true
  }

  const changed = [], short = []
  const cur = Object.fromEntries([...ctxDays, ...days].map((d) => [d.date, d]))
  const dayBefore = (date) => { const x = pd(date); x.setDate(x.getDate() - 1); return cur[iso(x)] }
  let filled = 0

  const todo = days.filter((d) => !d.closed && hasShifts(d) && d.date >= from)

  // Can `name` take another day on `date` and still leave their "never both off" pairs enough days that
  // week to cover every other day? A day needs cover unless both always have it off.
  const coverRoom = (name, date, todayShifts) => {
    const wk = weekKey(date)
    for (const [a2, b2] of cover) {
      if (a2 !== name && b2 !== name) continue
      const mate = a2 === name ? b2 : a2
      const sh = (x) => (x.date === date ? todayShifts : x.shifts || {})
      const wkDays = Object.values(cur).filter((x) => weekKey(x.date) === wk && !x.closed && hasShifts(x))
      const needsCover = (x) => {
        const dw = pd(x.date).getDay()
        return !((loose[name]?.days_off || []).includes(dw) && (loose[mate]?.days_off || []).includes(dw))
      }
      const coveredToday = working(todayShifts[mate])
      if (!coveredToday) continue // taking this day covers it, so it can only help
      const open = wkDays.filter((x) => x.date !== date && needsCover(x) && !working(sh(x)[name]) && !working(sh(x)[mate])).length
      const left = (n) => (pool.some((q) => q.name === n) ? Math.max(0, MAX_DAYS_PER_WEEK - (week[wk + n] || 0)) : 0)
      if (left(name) - 1 + left(mate) < open) return false
    }
    return true
  }
  // Within each week, fill the hardest-to-staff days first (e.g. Sundays, when the opens-only
  // people are off), so the people with fewer available days aren't crowded out by the end of the week.
  const room = (d) => {
    const want = pattern[pd(d.date).getDay()] || { open: 0, mid: 0, close: 0 }
    const free = pool.filter((p) => !working((d.shifts || {})[p.name]) &&
      ['Open', 'Mid', 'Close'].some((l) => !ruleBreaks(p, d.date, l, off).length))
    return free.length - (want.open + (want.mid || 0) + want.close)
  }
  todo.sort((a, b) => weekKey(a.date).localeCompare(weekKey(b.date)) || room(a) - room(b) || a.date.localeCompare(b.date))
  // The last pass fills the busiest days of each week first, so anything that can't be covered
  // (everyone already has 5 days) comes from the quietest days.
  const byBusy = [...todo].sort((a, b) => weekKey(a.date).localeCompare(weekKey(b.date)) || busyRank(a.date) - busyRank(b.date) || a.date.localeCompare(b.date))

  // Two passes: first give every day its minimum closers and its lead shifts, then fill everything else. If there aren't
  // enough people (e.g. everyone already has 5 days that week), the shortage falls on opens and mids, not closers.
  // Weekly mix (e.g. Jeremy and Abelino: 3 opens, 1 mid, 1 close each week, closing on their close days,
  // preferred days first). Each such person's week is planned up front and placed in pass 0; later steps
  // don't move those shifts. Shifts they already have that week (incl. the other month's days) count.
  const plan = new Map() // "date|name" -> 'open' | 'mid' | 'close'
  const locked = new Set() // "date|name" placed from the plan
  const mixPeople = pool.filter((p) => mixOf(loose[p.name]))
  if (mixPeople.length) {
    const kindLabel = { open: opens.find((l) => !leadOf(types, l)) || opens[0], mid: mids[0], close: closes.find((l) => !leadOf(types, l)) || closes[0] }
    const slotsOf = { open: opens.length, mid: mids.length, close: closes.length }
    const KS = ['open', 'mid', 'close']
    const wkDays = {}
    for (const d of [...ctxDays, ...days]) (wkDays[weekKey(d.date)] = wkDays[weekKey(d.date)] || []).push(d)
    Object.keys(wkDays).sort().forEach((wk, wi) => {
      const wd = wkDays[wk].sort((a, b) => a.date.localeCompare(b.date))
      const fillable = (x) => x.date >= from && !ctxDates.has(x.date) && !x.closed && hasShifts(x)
      if (!wd.some(fillable)) return
      const can = (p, x, k) => !!kindLabel[k] && !ruleBreaks(loose[p.name], x.date, kindLabel[k], off, null, types).length
      const free = (p) => wd.filter((x) => fillable(x) && !working((x.shifts || {})[p.name]) && KS.some((k) => can(p, x, k)))

      // Room left on each day for each kind: the day's numbers (Fill dialog) minus shifts already on it,
      // minus what requests and always-works people will take before the plan is placed.
      const room = {}, cap = {}
      for (const x of wd.filter(fillable)) {
        const dow = pd(x.date).getDay(), want = pattern[dow] || {}
        const have = { open: 0, mid: 0, close: 0 }
        for (const l of Object.values(x.shifts || {})) if (working(l) && have[kind(l)] !== undefined) have[kind(l)]++
        room[x.date] = { open: (want.open || 0) - have.open, mid: (want.mid || 0) - have.mid, close: (want.close || 0) - have.close }
        cap[x.date] = { open: slotsOf.open - have.open, mid: slotsOf.mid - have.mid, close: slotsOf.close - have.close }
        let aw = 0
        for (const q of pool) {
          if (mixOf(loose[q.name]) || working((x.shifts || {})[q.name])) continue
          const k = off?.want?.get(`${x.date}|${q.name}`)
          const kk = k || ((q.work_days || []).includes(dow) && !off.has(`${x.date}|${q.name}`) ? (aw++ % 2 ? 'open' : 'close') : null)
          if (kk) { room[x.date][kk]--; cap[x.date][kk]-- }
        }
      }

      const planned = {}, need = {}, tasks = []
      for (const p of mixPeople) {
        const lp = loose[p.name], mix0 = mixOf(lp)
        // This person's turn for the extra close this week: one open becomes a close (e.g. 1 open, 1 mid, 3 closes).
        const mix = heavyPlan?.[wk]?.includes(p.name) && canTopUp(mix0) ? { ...mix0, open: mix0.open - 1, close: mix0.close + 1 } : mix0
        const have = { open: 0, mid: 0, close: 0 }
        let worked = 0
        for (const x of wd) { const l = (x.shifts || {})[p.name]; if (working(l)) { worked++; if (have[kind(l)] !== undefined) have[kind(l)]++ } }
        const cand = free(p)
        const n = Math.min(MAX_DAYS_PER_WEEK - worked, cand.length)
        planned[p.name] = {}
        if (n <= 0) continue
        // Which shifts are still owed this week. In a short week, opens and closes come before mids.
        const rem = { open: Math.max(0, mix.open - have.open), mid: Math.max(0, mix.mid - have.mid), close: Math.max(0, mix.close - have.close) }
        const kinds = []
        for (const k of ['open', 'close', 'open', 'mid', 'close', 'open', 'close', 'mid', 'open', 'close', 'mid', 'open']) {
          if (kinds.length >= n) break
          if (rem[k] > 0) { kinds.push(k); rem[k]-- }
        }
        // A day they asked for a certain shift is planned as that shift.
        for (const x of cand) {
          const k = off?.want?.get(`${x.date}|${p.name}`)
          if (!k || !kinds.length) continue
          const i = kinds.indexOf(k) >= 0 ? kinds.indexOf(k) : kinds.indexOf('open') >= 0 ? kinds.indexOf('open') : 0
          kinds.splice(i, 1)
          planned[p.name][x.date] = k; room[x.date][k]--; cap[x.date][k]--
        }
        need[p.name] = cand
        for (const k of kinds) tasks.push({ p, k })
      }

      const mates = (p) => cover.filter((pr) => pr.includes(p.name)).map((pr) => pr.find((n) => n !== p.name))
      // Is `m` off on day x (so p has to work it)? Uses the plan so far for people being planned.
      const mateOff = (p, x, m) => {
        const mp = loose[m], lp = loose[p.name], dw = pd(x.date).getDay()
        if (!mp || ((lp.days_off || []).includes(dw) && (mp.days_off || []).includes(dw))) return false
        if (working((x.shifts || {})[m])) return false
        if (planned[m]) return !planned[m][x.date] && (!need[m] || !need[m].some((y) => y.date === x.date) || Object.keys(planned[m]).length >= Math.min(MAX_DAYS_PER_WEEK, need[m].length))
        return (mp.days_off || []).includes(dw) || off.has(`${x.date}|${m}`)
      }
      const options = (t) => (need[t.p.name] || []).filter((x) => !planned[t.p.name][x.date] && can(t.p, x, t.k) && cap[x.date][t.k] > 0)
      const score = (t, x) => {
        const p = t.p, mix = mixOf(loose[p.name]), dw = pd(x.date).getDay()
        let s = room[x.date][t.k] * 10 // the day still needs this kind of shift
        if (mates(p).some((m) => mateOff(p, x, m)) || (p.work_days || []).includes(dw)) s += 100 // they have to work this day
        if (t.k === 'close') {
          const pref0 = mix.close_pref.length ? mix.close_pref : mix.close_days
          const pref = wi % 2 ? [...pref0].reverse() : pref0 // take turns which preferred day comes first
          const i = pref.indexOf(dw)
          if (i >= 0) s += 40 - i * 5
          if (mates(p).some((m) => planned[m]?.[x.date] === 'close')) s -= 25 // not both closing the same day
        }
        if (t.k === 'mid' && mates(p).some((m) => planned[m]?.[x.date] === 'mid')) s -= 25
        return s - busyRank(x.date) * 0.1 + (shuffle ? Math.random() * 0.05 : 0)
      }
      // Place the hardest-to-place shift first (fewest days it could go), on the day that needs it most.
      while (tasks.length) {
        let bi = -1, bo = null
        for (let i = 0; i < tasks.length; i++) {
          const o = options(tasks[i])
          const tight = o.filter((x) => room[x.date][tasks[i].k] > 0).length
          if (bi < 0 || tight < bo.tight || (tight === bo.tight && o.length < bo.o.length)) { bi = i; bo = { o, tight } }
        }
        const t = tasks.splice(bi, 1)[0]
        if (!bo.o.length) continue
        const x = bo.o.reduce((a, b) => (score(t, b) > score(t, a) ? b : a))
        planned[t.p.name][x.date] = t.k; room[x.date][t.k]--; cap[x.date][t.k]--
      }
      for (const [n, m] of Object.entries(planned)) for (const [dt, k] of Object.entries(m)) plan.set(`${dt}|${n}`, k)
    })
  }

  const touchedDates = new Set()
  // Pass 0: people who always work this weekday (e.g. Shaw and Jenny on Fridays and Saturdays) go on first.
  for (const pass of [0, 1, 2]) for (const d0 of (pass === 2 ? byBusy : todo)) {
    const d = cur[d0.date]
    const dow = pd(d.date).getDay(), want = pattern[dow] || { open: 0, mid: 0, close: 0 }
    const shifts = { ...Object.fromEntries(people.map((p) => [p.name, 'OFF'])), ...d.shifts }
    const taken = new Set(Object.values(shifts).filter(working))
    const unfilled = new Set(d.unfilled || [])
    const wk = weekKey(d.date)
    const prev = dayBefore(d.date)
    let touched = false

    // Closes and mids first: opens-only people can't take them, so this leaves the opens for them.
    const all = [...closes.slice(0, want.close), ...mids.slice(0, want.mid || 0), ...opens.slice(0, want.open)]
    const need = pass === 0 ? [] : (pass === 1
      // Pass 1: the minimum closers, one mid, and the lead shifts (O1 opening, C10 closing procedure).
      ? [...new Set([...closes.slice(0, Math.min(want.close, MIN_CLOSERS)), ...mids.slice(0, Math.min(want.mid || 0, MIN_MIDS)), ...all.filter((l) => leadOf(types, l))])]
      // Pass 2: everything else, in the managers' "Which shifts to fill first" order (e.g. 4 opens before a 2nd mid).
      : [...closes.slice(0, want.close).map((l, i) => [l, slotGroup('close', i)]), ...mids.slice(0, want.mid || 0).map((l, i) => [l, slotGroup('mid', i)]),
        ...opens.slice(0, want.open).map((l, i) => [l, slotGroup('open', i)])]
        .map(([l, g], i) => [l, slotRank(g) * 100 + i]).sort((a, b) => a[1] - b[1]).map(([l]) => l)).filter((l) => !taken.has(l))
    // Pass 1 also makes sure one of each cover pair (Jeremy / Abelino) works, so their days off don't overlap.
    // Whoever has fewer days that week takes it, so their days off alternate.
    if (pass === 0) {
      const due = pool.filter((p) => (p.work_days || []).includes(dow) && !working(shifts[p.name]) && (week[wk + p.name] || 0) < MAX_DAYS_PER_WEEK)
        .sort((a, b) => rank[a.name] - rank[b.name])
      if (pd(d.date).getDate() % 2) due.reverse() // alternate who picks first, so opens and closes trade off
      for (const p of due) {
        // When "never both off" comes first, skip an always-works day if taking it would leave the
        // pair too few days that week to cover every other day (5-day limit, including the other month).
        if (coverFirst && !coverRoom(p.name, d.date, shifts)) continue
        const l = all.find((x) => !taken.has(x) && pairOk(p, x, shifts) && !ruleBreaks(p, d.date, x, off, stationOf(types, d, x), types).length)
        if (!l) continue // e.g. they asked for the day off
        shifts[p.name] = l; taken.add(l); unfilled.delete(l); bump(p.name, wk, l); filled++; touched = true
        placed.add(`${d.date}|${p.name}`)
      }
      // Requested shifts ("opens only" / "closes only" on a date) are a request to work that shift, so
      // requesters are placed next, before anyone else claims the opens or closes. Fewest days that week
      // go first. If more people ask than the day's numbers allow, the extra shift slots are used
      // (e.g. Open 5). Still within the 5-day limit and everyone's rules.
      const askers = pool.filter((p) => off?.want?.get(`${d.date}|${p.name}`) && !working(shifts[p.name]) && (week[wk + p.name] || 0) < MAX_DAYS_PER_WEEK)
        .sort((a, b) => (week[wk + a.name] || 0) - (week[wk + b.name] || 0) || rank[a.name] - rank[b.name])
      for (const p of askers) {
        if (coverFirst && !coverRoom(p.name, d.date, shifts)) continue
        const k = off.want.get(`${d.date}|${p.name}`)
        const ofKind = k === 'open' ? opens : k === 'close' ? closes : mids
        const ok = (x) => !taken.has(x) && pairOk(p, x, shifts) && !ruleBreaks(p, d.date, x, off, stationOf(types, d, x), types).length
        // Day's own slots first, non-lead before lead (leads stay for people who can run them), then extra slots.
        const l = [...all.filter((x) => kind(x) === k && !leadOf(types, x)), ...all.filter((x) => kind(x) === k), ...ofKind].find(ok)
        if (!l) continue
        shifts[p.name] = l; taken.add(l); unfilled.delete(l); bump(p.name, wk, l); filled++; touched = true
        placed.add(`${d.date}|${p.name}`)
      }
      // People with a set weekly mix: place the shift planned for them today.
      for (const p of mixPeople) {
        const k = plan.get(`${d.date}|${p.name}`)
        if (!k || working(shifts[p.name]) || (week[wk + p.name] || 0) >= MAX_DAYS_PER_WEEK) continue
        const ofKind = k === 'open' ? opens : k === 'close' ? closes : mids
        const ok = (x) => !taken.has(x) && pairOk(p, x, shifts) && !ruleBreaks(loose[p.name], d.date, x, off, stationOf(types, d, x), types).length
        // Higher-numbered slots first, so the low numbers (and O1 / C10) stay for the people who run them.
        const l = [...all.filter((x) => kind(x) === k).reverse(), ...[...ofKind].reverse()].find(ok)
        if (!l) continue
        shifts[p.name] = l; taken.add(l); unfilled.delete(l); bump(p.name, wk, l); filled++; touched = true
        placed.add(`${d.date}|${p.name}`); locked.add(`${d.date}|${p.name}`)
      }
    }
    if (pass === 1) for (const pair of cover) {
      // Only people Fill draft is scheduling can be placed; if the other one was scheduled by hand
      // and is off, the one being scheduled covers the day.
      const members = pool.filter((p) => pair.includes(p.name))
      if (!members.length || pair.some((n) => working(shifts[n]))) continue
      let pick = null
      for (const p of [...members].sort((a, b) => (week[wk + a.name] || 0) - (week[wk + b.name] || 0) || (month[a.name] || 0) - (month[b.name] || 0) || rank[a.name] - rank[b.name])) {
        if ((week[wk + p.name] || 0) >= MAX_DAYS_PER_WEEK) continue
        const l = [...all].reverse().find((x) => !taken.has(x) && pairOk(p, x, shifts) && !ruleBreaks(p, d.date, x, off, stationOf(types, d, x), types).length)
        if (l) { pick = [p, l]; break }
      }
      if (!pick) continue
      const [p, l] = pick
      shifts[p.name] = l; taken.add(l); unfilled.delete(l); bump(p.name, wk, l); filled++; touched = true
      placed.add(`${d.date}|${p.name}`)
    }
    for (const l of need.filter((x) => !taken.has(x))) {
      const st = stationOf(types, d, l)
      const cands = pool.filter((p) => !working(shifts[p.name]) && (week[wk + p.name] || 0) < MAX_DAYS_PER_WEEK && pairOk(p, l, shifts) &&
        !ruleBreaks(p, d.date, l, off, st, types).length)
      if (!cands.length) { if (pass === 2) { short.push({ date: d.date, label: l }); if (!unfilled.has(l)) { unfilled.add(l); touched = true } }; continue }
      const worked = (p) => (prev && working((prev.shifts || {})[p.name]) ? 1 : 0)
      // Weekly-open rule, up front: opens go first to people with no open yet this week, and other
      // shifts to people who already have one (the trade step at the end catches what's left).
      const needs = (q) => (openWk[wk + q.name] ? 1 : 0)
      const isOpen = kind(l) === 'open'
      cands.sort((a, b) => (week[wk + a.name] || 0) - (week[wk + b.name] || 0)
        || (isOpen ? needs(a) - needs(b) : needs(b) - needs(a))
        || (month[a.name] || 0) - (month[b.name] || 0)
        || worked(a) - worked(b)
        || rank[a.name] - rank[b.name])
      // People limited to certain shifts or stations have fewer chances, so they get first pick
      // of a slot they can work unless they're already ahead of the person who'd get it.
      const top = cands[0]
      // Someone who asked for this kind of shift today gets it, unless they're already ahead for the week.
      const asked = cands.find((p) => off?.want?.get(`${d.date}|${p.name}`) === kind(l) &&
        (week[wk + p.name] || 0) <= (week[wk + top.name] || 0))
      const limited = (p) => p.shift_kind !== 'any' || p.can_lead === false || (SHOW_STATIONS && (p.stations || []).length > 0)
      const best = asked || cands.find((p) => limited(p) &&
        (week[wk + p.name] || 0) <= (week[wk + top.name] || 0) &&
        (month[p.name] || 0) <= (month[top.name] || 0)) || top
      shifts[best.name] = l
      placed.add(`${d.date}|${best.name}`)
      unfilled.delete(l)
      bump(best.name, wk, l)
      filled++; touched = true
    }
    const row = { ...d, shifts, unfilled: [...unfilled] }
    cur[d.date] = row
    if (touched) touchedDates.add(d.date)
  }
  // Rebalance step: shortages should land on the quietest days. When a busier day is short and a quieter
  // day in the same week is staffed, move someone from the quieter day to the busier one, as long as it
  // breaks no rule and the quieter day keeps its 4 closers, one mid and lead shifts.
  const coverMate = {}
  for (const [a2, b2] of cover) { coverMate[a2] = [...(coverMate[a2] || []), b2]; coverMate[b2] = [...(coverMate[b2] || []), a2] }
  const essential = (row, n, l) => {
    const ls = Object.values(row.shifts)
    if (leadOf(types, l)) return true
    if (off?.want?.get(`${row.date}|${n}`)) return true // they asked to work this day; don't move them
    if (locked.has(`${row.date}|${n}`)) return true // part of someone's set weekly mix
    if (kind(l) === 'close' && ls.filter((x) => kind(x) === 'close').length <= MIN_CLOSERS) return true
    if (kind(l) === 'mid' && ls.filter((x) => kind(x) === 'mid').length <= MIN_MIDS) return true
    const dow2 = pd(row.date).getDay()
    for (const m of coverMate[n] || []) {
      const pm = loose[m]
      const bothOff = (loose[n]?.days_off || []).includes(dow2) && (pm?.days_off || []).includes(dow2)
      if (pm && !bothOff && !working(row.shifts[m])) return true // they'd both be off
    }
    for (const m of sameOf[n] || []) if (working(row.shifts[m])) return true // keep same-shift pairs together
    return false
  }
  for (let guard = 0; guard < 400; guard++) {
    let moved = false
    const order = [...short].sort((a2, b2) => busyRank(a2.date) - busyRank(b2.date))
    for (const s2 of order) {
      if (moved) break
      const A = cur[s2.date], wk = weekKey(s2.date)
      const quieter = Object.values(cur).filter((B) => B.date >= from && !ctxDates.has(B.date) && !B.closed && hasShifts(B) && weekKey(B.date) === wk && busyRank(B.date) > busyRank(s2.date))
        .sort((b1, b2) => busyRank(b2.date) - busyRank(b1.date))
      for (const B of quieter) {
        if (moved) break
        for (const [n, lb] of Object.entries(B.shifts)) {
          if (!working(lb) || !placed.has(`${B.date}|${n}`) || working((A.shifts || {})[n])) continue
          const p = pool.find((q) => q.name === n)
          if (!p || essential(B, n, lb)) continue
          if (!pairOk(p, s2.label, A.shifts) || ruleBreaks(p, A.date, s2.label, off, stationOf(types, A, s2.label), types).length) continue
          if (kind(lb) === 'open' && kind(s2.label) !== 'open') {
            const wkDays2 = Object.values(cur).filter((x) => weekKey(x.date) === wk)
            if (wkDays2.filter((x) => kind((x.shifts || {})[n]) === 'open').length <= 1) continue // keep their weekly open
          }
          cur[B.date] = { ...B, shifts: { ...B.shifts, [n]: 'OFF' }, unfilled: [...new Set([...(B.unfilled || []), lb])] }
          cur[A.date] = { ...A, shifts: { ...A.shifts, [n]: s2.label }, unfilled: (A.unfilled || []).filter((u) => u !== s2.label) }
          placed.delete(`${B.date}|${n}`); placed.add(`${A.date}|${n}`)
          short.splice(short.indexOf(s2), 1, { date: B.date, label: lb })
          touchedDates.add(A.date); touchedDates.add(B.date)
          moved = true
          break
        }
      }
    }
    if (!moved) break
  }

  // Shift-priority step: on a day that's still short, move someone from a lower-priority shift to an
  // empty higher-priority one (e.g. the 2nd mid becomes the 4th open when "4 opens" is above "2nd mid").
  // Only shifts this run filled in are moved, and only if the move breaks no rule.
  for (const d0 of todo) {
    for (let guard = 0; guard < 20; guard++) {
      const row = cur[d0.date], sh = { ...(row.shifts || {}) }
      const count = { open: 0, mid: 0, close: 0 }
      for (const l of Object.values(sh)) if (working(l) && count[kind(l)] !== undefined) count[kind(l)]++
      const wk = weekKey(row.date)
      let move = null
      const empties = (row.unfilled || []).filter((u) => types.some((t) => t.label === u) && !Object.values(sh).includes(u))
        .sort((a, b) => slotRank(slotGroup(kind(a), count[kind(a)])) - slotRank(slotGroup(kind(b), count[kind(b)])))
      for (const u of empties) {
        if (move) break
        const gain = slotRank(slotGroup(kind(u), count[kind(u)]))
        const donors = Object.entries(sh).filter(([n, l]) => working(l) && kind(l) !== kind(u) && !leadOf(types, l) && placed.has(`${row.date}|${n}`) && !locked.has(`${row.date}|${n}`))
          .sort((a, b) => slotRank(slotGroup(kind(b[1]), count[kind(b[1])] - 1)) - slotRank(slotGroup(kind(a[1]), count[kind(a[1])] - 1)))
        for (const [n, l] of donors) {
          if (slotRank(slotGroup(kind(l), count[kind(l)] - 1)) <= gain) continue
          const p = pool.find((q) => q.name === n)
          if (!p || (sameOf[n] || []).some((m) => working(sh[m]))) continue
          const without = { ...sh, [n]: 'OFF' }
          if (!pairOk(p, u, without) || ruleBreaks(p, row.date, u, off, stationOf(types, row, u), types).length) continue
          if (kind(l) === 'open') {
            const wkDays2 = Object.values(cur).filter((x) => weekKey(x.date) === wk)
            if (wkDays2.filter((x) => kind((x.shifts || {})[n]) === 'open').length <= 1) continue // keep their weekly open
          }
          move = [n, l, u]; break
        }
      }
      if (!move) break
      const [n, l, u] = move
      cur[row.date] = { ...row, shifts: { ...sh, [n]: u }, unfilled: [...new Set([...(row.unfilled || []).filter((x) => x !== u), l])] }
      const si = short.findIndex((s2) => s2.date === row.date && s2.label === u)
      if (si >= 0) short.splice(si, 1, { date: row.date, label: l })
      touchedDates.add(row.date)
    }
  }

  // Close top-up: a day still under 4 closers takes one from someone on a weekly mix like 2 opens, 1 mid,
  // 2 closes. Their open that day becomes a close, so that week reads 1 open, 1 mid, 3 closes (and the
  // open is left needing cover). Taken in turns: whoever has had the fewest such weeks this month goes
  // first, so if Nate takes it one week, someone else takes the next.
  const extraClose = {} // name -> weeks this month with the extra close
  const topUpLog = {} // week -> extra closes this step had to add
  const weekOf = {}
  for (const d of [...ctxDays, ...days]) (weekOf[weekKey(d.date)] = weekOf[weekKey(d.date)] || []).push(d.date)
  const closesInWeek = (n, wk) => weekOf[wk].filter((dt) => kind((cur[dt]?.shifts || {})[n]) === 'close').length
  const opensInWeek = (n, wk) => weekOf[wk].filter((dt) => kind((cur[dt]?.shifts || {})[n]) === 'open').length
  const topUps = pool.filter((p) => canTopUp(mixOf(loose[p.name])))
  if (topUps.length) {
    // Weeks already in this month (before today) that had the extra close count toward the turns.
    for (const wk of Object.keys(weekOf)) {
      if (!weekOf[wk].some((dt) => days.some((d) => d.date === dt) && dt < from)) continue
      for (const p of topUps) if (closesInWeek(p.name, wk) > mixOf(loose[p.name]).close) extraClose[p.name] = (extraClose[p.name] || 0) + 1
    }
    // Turns already handed out up front count too, so a top-up here goes to someone else first.
    for (const names of Object.values(heavyPlan || {})) for (const n of names) extraClose[n] = (extraClose[n] || 0) + 1
    for (const d0 of [...todo].sort((a, b) => a.date.localeCompare(b.date))) {
      const want = pattern[pd(d0.date).getDay()] || {}
      const minC = Math.min(want.close || 0, MIN_CLOSERS)
      for (let guard = 0; guard < 6; guard++) {
        const row = cur[d0.date], sh = row.shifts || {}, wk = weekKey(row.date)
        if (Object.values(sh).filter((l) => kind(l) === 'close').length >= minC) break
        const taken = new Set(Object.values(sh).filter(working))
        const cands = topUps.filter((p) => {
          const l = sh[p.name], m = mixOf(loose[p.name])
          return kind(l) === 'open' && !leadOf(types, l) && placed.has(`${row.date}|${p.name}`) && !off?.want?.get(`${row.date}|${p.name}`) &&
            closesInWeek(p.name, wk) <= m.close && opensInWeek(p.name, wk) >= 2 && !(sameOf[p.name] || []).some((x) => working(sh[x]))
        }).sort((a, b) => (extraClose[a.name] || 0) - (extraClose[b.name] || 0) || rank[a.name] - rank[b.name])
        let done = false
        for (const p of cands) {
          const without = { ...sh, [p.name]: 'OFF' }
          const freeC = [...closes.filter((x) => !leadOf(types, x)), ...closes.filter((x) => leadOf(types, x))]
            .find((x) => !taken.has(x) && pairOk(p, x, without) && !ruleBreaks(loose[p.name], row.date, x, off, stationOf(types, row, x), types).length)
          if (!freeC) continue
          const was = sh[p.name]
          cur[row.date] = { ...row, shifts: { ...sh, [p.name]: freeC }, unfilled: [...new Set([...(row.unfilled || []).filter((u) => u !== freeC), was])] }
          const si = short.findIndex((s2) => s2.date === row.date && s2.label === freeC)
          if (si >= 0) short.splice(si, 1, { date: row.date, label: was }); else short.push({ date: row.date, label: was })
          extraClose[p.name] = (extraClose[p.name] || 0) + 1
          topUpLog[wk] = (topUpLog[wk] || 0) + 1
          locked.add(`${row.date}|${p.name}`); touchedDates.add(row.date)
          done = true
          break
        }
        if (!done) break
      }
    }
  }

  // Weekly-open step: everyone who works a week gets at least one open in it. Someone with only
  // closes/mids trades one of their shifts with a person who has an open that day, as long as neither
  // breaks a rule. Trades go to people with more than one open that week first, and to people who
  // prefer opens (Jeremy, Abelino) last. Only cells this run filled in are traded.
  const opensIn = (name, wkDays) => wkDays.filter((x) => kind((cur[x.date].shifts || {})[name]) === 'open').length
  const weeksMap = {}
  for (const d of [...ctxDays, ...days]) if (!d.closed && hasShifts(d)) (weeksMap[weekKey(d.date)] = weeksMap[weekKey(d.date)] || []).push(d)
  const fits = (p, date, label, shifts) => {
    const dd = cur[date]
    if (!pairOk(p, label, shifts)) return false
    return !ruleBreaks(loose[p.name], date, label, off, stationOf(types, dd, label), types).length
  }
  let traded = 0
  for (const wkDays of Object.values(weeksMap)) {
    if (!wkDays.some((x) => x.date >= from && !ctxDates.has(x.date))) continue
    const order = shuffle ? [...pool].sort((a, b) => rank[a.name] - rank[b.name]) : pool
    for (const p of order) {
      if (loose[p.name].shift_kind === 'close') continue
      const worksWeek = wkDays.some((x) => working((cur[x.date].shifts || {})[p.name]))
      if (!worksWeek || opensIn(p.name, wkDays) > 0) continue
      let done = false
      for (const x of wkDays) {
        if (done || x.date < from) continue
        const row = cur[x.date], sh = row.shifts || {}, mine = sh[p.name]
        if (!working(mine) || kind(mine) === 'open' || !placed.has(`${x.date}|${p.name}`) || locked.has(`${x.date}|${p.name}`)) continue
        // Anyone on a "same shifts" pair with p who's working that day has to move to an open too.
        const mates = (sameOf[p.name] || []).filter((m) => working(sh[m]))
        if (mates.some((m) => kind(sh[m]) !== kind(mine) || !placed.has(`${x.date}|${m}`))) continue
        const group = [p.name, ...mates]
        const partners = pool.filter((q) => !group.includes(q.name) && kind(sh[q.name]) === 'open' && placed.has(`${x.date}|${q.name}`) && !locked.has(`${x.date}|${q.name}`) &&
          (opensIn(q.name, wkDays) > 1 || loose[q.name].shift_kind === 'prefer_open'))
          .sort((a, b) => (loose[a.name].shift_kind === 'prefer_open') - (loose[b.name].shift_kind === 'prefer_open') || opensIn(b.name, wkDays) - opensIn(a.name, wkDays))
        // Try sets of partners (one per group member) until every trade fits every rule.
        const tryPick = (i, used, next) => {
          if (i === group.length) {
            const ok = [...group, ...used].every((n) => fits(loose[n], x.date, next[n], next))
            return ok ? next : null
          }
          for (const q of partners) {
            if (used.includes(q.name)) continue
            if (loose[q.name].shift_kind === 'prefer_open' && opensIn(q.name, wkDays) <= 1) continue
            const res = tryPick(i + 1, [...used, q.name], { ...next, [group[i]]: sh[q.name], [q.name]: sh[group[i]] })
            if (res) return res
          }
          return null
        }
        const next = group.length <= 3 ? tryPick(0, [], { ...sh }) : null
        if (!next) continue
        cur[x.date] = { ...row, shifts: next }
        touchedDates.add(x.date); traded += group.length; done = true
      }
    }
  }

  for (const dt of touchedDates) changed.push(cur[dt])
  changed.sort((a, b) => a.date.localeCompare(b.date))
  return { changed, filled, short, traded, topUpLog, topUpPeople: topUps.map((p) => p.name), rankOf: rank, earlier: extraClose }
}

// Fill draft. If the first try had to add extra closes (a day under 4 closers), it works out how many
// each week needs and gives those weeks out in turns before filling again: whoever has had the fewest
// weeks with the extra close this month goes next (so if Nate had it one week, someone else has it the
// next). The second try is used unless it leaves more days under 4 closers.
export function fillDraft(opts) {
  let best = fillDraftOnce(opts)
  if (!Object.keys(best.topUpLog).length) return best
  const days0 = Object.fromEntries(opts.days.map((d) => [d.date, d]))
  const under = (res) => {
    const by = { ...days0 }
    for (const c of res.changed) by[c.date] = c
    return Object.values(by).filter((d) => d.date >= opts.from && !d.closed && hasShifts(d) &&
      Object.values(d.shifts || {}).filter((l) => kind(l) === 'close').length < Math.min(MIN_CLOSERS, (opts.pattern[pd(d.date).getDay()] || {}).close || 0)).length
  }
  // How uneven the turns are: most minus fewest extra-close weeks among the people who can take them.
  const spread = (res) => { const v = res.topUpPeople.map((n) => res.turns?.[n] || 0); return v.length ? Math.max(...v) - Math.min(...v) : 0 }
  best.turns = { ...best.earlier }
  let need = { ...best.topUpLog }, last = best
  for (let round = 0; round < 3; round++) {
    // Hand the weeks out in turns: fewest so far first, then a fixed order (random when regenerating).
    const count = Object.fromEntries(last.topUpPeople.map((n) => [n, 0]))
    const plan = {}
    for (const wk of Object.keys(need).sort()) {
      plan[wk] = [...last.topUpPeople].sort((a, b) => count[a] - count[b] || last.rankOf[a] - last.rankOf[b]).slice(0, need[wk])
      for (const n of plan[wk]) count[n]++
    }
    const res = fillDraftOnce({ ...opts, heavyPlan: plan })
    res.turns = res.earlier
    const better = under(res) < under(best) || (under(res) === under(best) && spread(res) < spread(best))
    if (better) best = res
    if (!Object.keys(res.topUpLog).length) break
    // Weeks that still needed more get one more turn each next round.
    need = { ...need }
    for (const [wk, n] of Object.entries(res.topUpLog)) need[wk] = (need[wk] || 0) + n
    last = res
  }
  return best
}

// "Start over": clear every shift Fill draft manages (people in the equal share) from `from` on,
// keeping hand-scheduled people (e.g. Jenny, Shaw), past days and closed days as they are.
export function clearForRegenerate({ days, staff, from }) {
  const share = new Set(staff.filter((p) => p.active && p.on_schedule && p.equal_share !== false).map((p) => p.name))
  return days.map((d) => {
    if (d.closed || !hasShifts(d) || d.date < from) return d
    const shifts = Object.fromEntries(Object.entries(d.shifts).map(([n, l]) => [n, share.has(n) ? 'OFF' : l]))
    return { ...d, shifts, unfilled: [] }
  })
}

// Is this cell there because someone asked for it? A requested day off, a requested open/close
// they got, or a shift from an approved swap or pickup.
export function isRequested(off, date, name, label) {
  const k = `${date}|${name}`
  if (off.has(k) && !working(label)) return true
  const want = off.want?.get(k)
  if (want && working(label) && kind(label) === want) return true
  return working(label) && !!off.granted?.has(k)
}

// Everyone's standing preferences in plain words, for the managers' Preferences card.
export function prefPhrases(p, allStaff, types, pairs = DEFAULT_PAIRS) {
  const days = (xs) => [...xs].sort().map((d) => DOW[d]).join(', ')
  const out = []
  if ((p.days_off || []).length) out.push(`Off ${days(p.days_off)}`)
  if ((p.work_days || []).length) out.push(`Always works ${days(p.work_days)}`)
  if (p.shift_kind === 'open') out.push('Opens only')
  if (p.shift_kind === 'close') out.push('Closes only')
  if (p.shift_kind === 'prefer_open' && !mixOf(p)) out.push('Opens preferred (closes only when needed)')
  if (mixOf(p)) { const m = mixOf(p), c = closeDaysText(m); out.push(`Each week: ${mixText(m)}${c ? `; ${c}` : ''}`) }
  for (const [d, ks] of Object.entries(p.no_shifts || {}).sort()) if (ks.length) out.push(dayShiftPhrase(p, +d))
  if (p.can_lead === false) {
    const leads = (types || []).filter((t) => t.lead).map((t) => code(t.label))
    out.push(`Never ${leads.length ? leads.join(' or ') : 'a lead shift'}`)
  }
  if (p.equal_share === false) out.push('Scheduled by hand unless switched on in Fill')
  for (const pair of pairs.cover) if (pair.includes(p.name)) out.push(`Never off the same day as ${pair.find((n) => n !== p.name)}`)
  for (const pair of pairs.opposite) if (pair.includes(p.name)) out.push(`Opposite shift to ${pair.find((n) => n !== p.name)} when both work`)
  for (const pair of pairs.same || []) if (pair.includes(p.name)) out.push(`Same shift type as ${pair.find((n) => n !== p.name)} when both work`)
  if (SHOW_STATIONS && (p.stations || []).length) out.push(`Stations: ${p.stations.join(', ')}`)
  return out
}

// Days with no mid at all, in a month that uses mids (so a day off for both mids stands out).
export function noMidIssues(days) {
  const used = days.some((d) => !d.closed && Object.values(d.shifts || {}).some((l) => kind(l) === 'mid'))
  if (!used) return []
  return days.filter((d) => !d.closed && hasShifts(d) && Object.values(d.shifts).some(working) && !Object.values(d.shifts).some((l) => kind(l) === 'mid'))
    .map((d) => ({ d, i: { t: 'nomid', msg: 'No mid shift this day (should have at least one)' } }))
}

// Anyone who works in a Monday–Sunday week but has no open in it (people set to closes only are skipped).
// Only full weeks are checked: a week split across two months can get its open from the other month.
export function openWeekIssues(days, people) {
  const by = {}, inMonth = {}
  for (const d of days) inMonth[weekKey(d.date)] = (inMonth[weekKey(d.date)] || 0) + 1
  for (const d of days) {
    if (d.closed || !hasShifts(d) || inMonth[weekKey(d.date)] < 7) continue
    const w = (by[weekKey(d.date)] = by[weekKey(d.date)] || { last: d, work: {}, open: {} })
    w.last = d
    for (const p of people) {
      const l = (d.shifts || {})[p.name]
      if (!working(l)) continue
      w.work[p.name] = true
      if (kind(l) === 'open') w.open[p.name] = true
    }
  }
  return Object.entries(by).flatMap(([k, w]) => people
    .filter((p) => p.shift_kind !== 'close' && w.work[p.name] && !w.open[p.name])
    .map((p) => ({ d: w.last, i: { t: 'noopen', msg: `${p.name} has no open shift the week of ${fmt(k)}`, who: [p.name] } })))
}

// People with a set weekly mix whose full Monday–Sunday week doesn't match it (managers' fix list).
export function weekMixIssues(days, people) {
  const mixed = people.filter((p) => mixOf(p))
  if (!mixed.length) return []
  const by = {}
  for (const d of days) (by[weekKey(d.date)] = by[weekKey(d.date)] || []).push(d)
  const out = []
  for (const [k, wd] of Object.entries(by)) {
    if (wd.length < 7) continue
    const last = wd.reduce((a, b) => (a.date > b.date ? a : b))
    for (const p of mixed) {
      const m = mixOf(p), c = { open: 0, mid: 0, close: 0 }
      for (const d of wd) { const l = (d.shifts || {})[p.name]; if (working(l) && c[kind(l)] !== undefined) c[kind(l)]++ }
      if (c.open === m.open && c.mid === m.mid && c.close === m.close) continue
      if (canTopUp(m) && c.open === m.open - 1 && c.mid === m.mid && c.close === m.close + 1) continue // a week with the extra close
      if (c.open + c.mid + c.close === 0) continue
      out.push({ d: last, i: { t: 'mix', msg: `${p.name} has ${mixText(c) || 'no shifts'} the week of ${fmt(k)} (set to ${mixText(m)})`, who: [p.name] } })
    }
  }
  return out
}

export const shortText = (short) => short.map((s) => `${fmt(s.date)} ${s.label}`).join(', ')
