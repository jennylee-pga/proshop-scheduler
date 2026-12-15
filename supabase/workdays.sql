-- Pro Shop Schedule: days people always work (unless they asked for the day off). Run after schema.sql.
-- Safe to re-run. 0 = Sunday ... 5 = Friday, 6 = Saturday. Also editable in the app: Month > Staff > tap a name.

update public.staff set work_days = '{5,6}' where name in ('Shaw', 'Jenny');

select name, work_days from public.staff where work_days <> '{}';
