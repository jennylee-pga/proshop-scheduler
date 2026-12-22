-- Lets staff (who don't sign in) see which dates were requested, so those shifts get the black box
-- on their schedule too. Only the person, the kind (off / open / close) and the dates; never the note.
-- The underlying day_requests table stays managers-only. Safe to re-run.
create or replace view public.day_request_marks with (security_invoker = false) as
  select id, staff_name, kind, start_date, end_date from public.day_requests;
revoke all on public.day_request_marks from anon, authenticated;
grant select on public.day_request_marks to anon, authenticated;

-- Weekly requests a manager entered (Requests > Every week), so each person sees theirs under
-- Requests too: weekdays off, always-works days and shifts by weekday. Names and weekdays only.
create or replace view public.staff_weekly_marks with (security_invoker = false) as
  select name, days_off, work_days, no_shifts from public.staff where active and on_schedule;
revoke all on public.staff_weekly_marks from anon, authenticated;
grant select on public.staff_weekly_marks to anon, authenticated;
