-- Pro Shop Schedule: mid shifts and stations. Run after schema.sql. Safe to re-run.
-- Each shift number has a station before lunch (station_am) and after lunch (station_pm).
-- Change them any time in Supabase: Table Editor > shift_types. One-day changes are made in the app.

-- Mid shifts: 8:00 AM to 4:00 PM, lunch at 12:45 PM (the next free spot on the lunch ladder).
insert into public.shift_types (label, kind, start_time, end_time, lunch, sort) values
  ('Mid 11', 'mid', '8:00 AM', '4:00 PM', '12:45 PM', 11),
  ('Mid 12', 'mid', '8:00 AM', '4:00 PM', '12:45 PM', 12)
on conflict (label) do update set kind = excluded.kind, start_time = excluded.start_time,
  end_time = excluded.end_time, lunch = excluded.lunch, sort = excluded.sort;

-- Default stations. Open 1 and Open 3 trade the cart barn and staging, for Jeremy and Abelino.
update public.shift_types s set station_am = v.am, station_pm = v.pm
from (values
  ('Open 1',   'Staging',           'Cart barn'),
  ('Open 2',   'Driving range',     'Starter'),
  ('Open 3',   'Cart barn',         'Staging'),
  ('Open 4',   'Starter',           'Pro shop'),
  ('Open 5',   'Pro shop',          'Short course'),
  ('Mid 11',   'Short course',      'Pro shop'),
  ('Mid 12',   'Pro shop',          'Short course'),
  ('Close 6',  'Staging',           'The turn'),
  ('Close 7',  'The turn',          'On-course marshal'),
  ('Close 8',  'On-course marshal', 'Driving range'),
  ('Close 9',  'Driving range',     'Cart barn'),
  ('Close 10', 'On-course marshal', 'Pro shop')
) as v(label, am, pm)
where s.label = v.label;

-- Jeremy and Abelino only work the cart barn and staging (and only open: see rules.sql).
update public.staff set stations = '{"Cart barn","Staging"}' where name in ('Jeremy', 'Abelino');

select label, start_time, end_time, lunch, station_am, station_pm from public.shift_types order by sort;
