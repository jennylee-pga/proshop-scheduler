-- Pro Shop Schedule: standing preferences added 2026-12-16. Run after schema.sql. Safe to re-run.
-- days_off: 0 = Sunday ... 6 = Saturday. no_shifts: weekday -> shift types they can't work that day.
-- All of these can also be changed in the app: Month > Staff > tap a name.

-- Abelino: Sundays and Thursdays off, and no closes on Mondays.
update public.staff set days_off = '{0,4}', no_shifts = '{"1": ["close"]}'::jsonb where name = 'Abelino';

select name, days_off, work_days, shift_kind, no_shifts, can_lead, equal_share from public.staff where name = 'Abelino';
