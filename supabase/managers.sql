-- Pro Shop Schedule: who can sign in as a manager.
-- Run after schema.sql and seed.sql. Safe to re-run.
-- This only marks these emails as managers. Their passwords are created separately in
-- Supabase: Authentication > Users > Add user > Create new user (tick "Auto Confirm User").

-- Staff no longer sign in, so nobody but the managers below needs an email on file.
update public.staff set role = 'staff'
  where role = 'manager' and name not in ('Jenny', 'Shaw', 'E. Keeler');
update public.staff set email = null
  where name not in ('Jenny', 'Shaw', 'E. Keeler');

update public.staff set email = 'jlee@thequarrygc.com',    role = 'manager' where name = 'Jenny';
update public.staff set email = 'staylor@thequarrygc.com', role = 'manager' where name = 'Shaw';

-- Manager who doesn't work shifts, so not a column on the grid.
insert into public.staff (name, email, role, on_schedule)
values ('E. Keeler', 'ekeeler@thequarrygc.com', 'manager', false)
on conflict (name) do update set email = excluded.email, role = 'manager', active = true;

select name, email, role, on_schedule from public.staff where role = 'manager' order by name;
