import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, must } from '../supabase.js'
import { iso, pd, todayIso } from './schedule.js'

// Columns the public may read. Emails are only visible to signed-in managers.
const PUBLIC_STAFF = 'id,name,role,on_schedule,active,sort'
// photo_url needs supabase/photos.sql; until it's run, load staff without it.
const loadStaff = async (email) => {
  const q = (cols) => supabase.from('staff').select(cols).order('sort').order('name')
  if (email) return must(q('*'))
  try { return await must(q(PUBLIC_STAFF + ',photo_url')) } catch { return must(q(PUBLIC_STAFF)) }
}

// Loads staff, shift types, the chosen month's days and recent requests,
// and keeps them fresh with Supabase realtime plus a refetch when the tab regains focus.
// email is the signed-in manager's email, or null for staff viewing without signing in.
export function useSchedule(email) {
  const [base, setBase] = useState({ loading: true, staff: [], types: [], timeChanges: [], months: [], published: {}, error: '' })
  const [month, setMonth] = useState(null)
  const [days, setDays] = useState(null)
  const [reqs, setReqs] = useState([])
  const [dayReqs, setDayReqs] = useState([])
  const [weeklyMarks, setWeeklyMarks] = useState([]) // staff view: each person's weekly requests (no other details)
  // Days from the next or previous month that share a Monday–Sunday week with this month's first or
  // last days (e.g. Dec 28–31 for January), so weekly rules can count them. Read only.
  const [edgeDays, setEdgeDays] = useState([])
  const [pairRules, setPairRules] = useState(null) // null = not loaded (or table missing): use the built-in pairs
  const [settings, setSettings] = useState(null)   // { key: value } from the settings table, managers only
  const monthRef = useRef(null)
  monthRef.current = month

  const loadBase = useCallback(async () => {
    try {
      const [staff, types, ms] = await Promise.all([
        loadStaff(email),
        must(supabase.from('shift_types').select('*').order('sort')),
        // Staff only get published months back; managers get drafts too.
        must(supabase.from('months').select('*').order('month')),
      ])
      const months = ms.map((r) => r.month)
      const published = Object.fromEntries(ms.map((r) => [r.month, r.published]))
      // Shift times that start from a given month. null = table not there yet (shift-times.sql not run).
      let timeChanges = null
      try { timeChanges = await must(supabase.from('shift_times').select('*').order('from_month')) } catch { /* use the original times */ }
      setBase({ loading: false, staff, types, timeChanges, months, published, error: '' })
      // Open on this month. If it isn't there (e.g. not published yet for staff), the next month that is,
      // and only if there's none, the latest past month. Never jump ahead to the newest month by default.
      const now = todayIso().slice(0, 7)
      const nearest = months.includes(now) ? now : months.find((x) => x > now) || months[months.length - 1] || null
      setMonth((m) => (m && months.includes(m) ? m : nearest))
    } catch (e) {
      setBase((b) => ({ ...b, loading: false, error: e.message }))
    }
  }, [email])

  const loadDays = useCallback(async (m) => {
    if (!m) { setDays([]); return }
    try {
      const rows = await must(supabase.from('days').select('*').eq('month', m).order('date'))
      if (monthRef.current === m) setDays(rows)
      if (rows.length) {
        const monday = (s) => { const x = pd(s); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }
        const from = iso(monday(rows[0].date))
        const toD = monday(rows[rows.length - 1].date); toD.setDate(toD.getDate() + 6)
        try {
          const edge = await must(supabase.from('days').select('*').gte('date', from).lte('date', iso(toD)).neq('month', m))
          if (monthRef.current === m) setEdgeDays(edge)
        } catch { if (monthRef.current === m) setEdgeDays([]) }
      } else setEdgeDays([])
    } catch (e) {
      setBase((b) => ({ ...b, error: e.message }))
    }
  }, [])

  const loadReqs = useCallback(async () => {
    // Schedule requests entered by managers (days off, opens/closes only). Managers only.
    if (email) {
      try { setDayReqs(await must(supabase.from('day_requests').select('*').order('start_date'))) }
      catch { /* table missing until schema.sql is re-run; carry on without it */ }
      try { setPairRules(await must(supabase.from('pair_rules').select('*').order('created_at'))) }
      catch { setPairRules(null) }
      try { setSettings(Object.fromEntries((await must(supabase.from('settings').select('*'))).map((r) => [r.key, r.value]))) }
      catch { setSettings(null) }
    }
    else {
      // Staff (not signed in) can't read the requests table, but they can see which dates were asked
      // for (person, kind, dates; no notes), so requested shifts get their black box for staff too.
      try { setDayReqs(await must(supabase.from('day_request_marks').select('*'))) }
      catch { setDayReqs([]) /* request-marks.sql not run yet */ }
      try { setWeeklyMarks(await must(supabase.from('staff_weekly_marks').select('*'))) }
      catch { setWeeklyMarks([]) /* request-marks.sql not re-run yet */ }
    }
    try {
      setReqs(await must(supabase.from('requests').select('*').order('created_at', { ascending: false }).limit(200)))
    } catch { /* requests are secondary; keep the last list */ }
  }, [email])

  useEffect(() => { loadBase(); loadReqs() }, [loadBase, loadReqs])
  useEffect(() => { setDays(null); loadDays(month) }, [month, loadDays])

  useEffect(() => {
    const ch = supabase
      .channel('schedule-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'days' }, () => loadDays(monthRef.current))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'requests' }, () => loadReqs())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'months' }, () => { loadBase(); loadDays(monthRef.current) })
      .subscribe()
    const onVis = () => {
      if (document.visibilityState === 'visible') { loadBase(); loadDays(monthRef.current); loadReqs() }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => { supabase.removeChannel(ch); document.removeEventListener('visibilitychange', onVis) }
  }, [loadBase, loadDays, loadReqs])

  const reload = useCallback(() => { loadBase(); loadDays(monthRef.current); loadReqs() }, [loadBase, loadDays, loadReqs])

  return { ...base, month, setMonth, days, edgeDays, reqs, dayReqs, weeklyMarks, pairRules, settings, reload }
}
