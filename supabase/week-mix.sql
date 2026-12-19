-- A set mix of shifts each week for some people (Staff dialog > Shifts each week).
-- week_mix = { "open": 3, "mid": 1, "close": 1, "close_days": [2, 3, 1], "close_pref": [2, 3] }
--   close_days = the only weekdays they close on (0 = Sunday; empty = any day); close_pref = the ones they'd rather.
-- Safe to re-run.
alter table public.staff add column if not exists week_mix jsonb;

-- Jeremy and Abelino: 3 opens, 1 mid and 1 close every week. They'd rather close on a Tuesday or
-- Wednesday; Jeremy can also close on a Monday (Abelino doesn't close Mondays).
update public.staff set week_mix = '{"open": 3, "mid": 1, "close": 1, "close_days": [2, 3, 1], "close_pref": [2, 3]}'::jsonb where name = 'Jeremy';
update public.staff set week_mix = '{"open": 3, "mid": 1, "close": 1, "close_days": [2, 3], "close_pref": [2, 3]}'::jsonb where name = 'Abelino';
