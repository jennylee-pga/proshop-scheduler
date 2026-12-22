-- Pro Shop Schedule: database schema
-- Run this once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- Then run seed.sql, then managers.sql.
-- Safe to re-run: it updates the security rules in place and keeps your data.

create extension if not exists pgcrypto;

-- ---------- Tables ----------

create table if not exists public.staff (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,          -- shown on the schedule; used as the key in days.shifts
  email       text unique,                   -- managers only: the address they sign in with
  role        text not null default 'staff' check (role in ('staff', 'manager')),
  on_schedule boolean not null default true, -- false = manager who isn't a column on the grid
  active      boolean not null default true,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);

-- Scheduling rules for each person (added later, so added as columns for existing installs).
alter table public.staff add column if not exists days_off    int[]   not null default '{}';   -- 0 = Sunday ... 6 = Saturday
alter table public.staff add column if not exists shift_kind  text    not null default 'any';  -- 'any' | 'open' | 'close'
alter table public.staff add column if not exists equal_share boolean not null default true;   -- counts toward the even split of shifts
do $$ begin
  alter table public.staff add constraint staff_shift_kind_chk check (shift_kind in ('any', 'open', 'close'));
exception when duplicate_object then null; end $$;
-- 'prefer_open' = opens, but a close is fine when needed (e.g. so everyone gets an open each week).
alter table public.staff drop constraint if exists staff_shift_kind_chk;
alter table public.staff add constraint staff_shift_kind_chk check (shift_kind in ('any', 'open', 'prefer_open', 'close'));

create table if not exists public.shift_types (
  label      text primary key,               -- e.g. 'Open 1', 'Close 6'
  kind       text not null check (kind in ('open', 'mid', 'close')),
  start_time text not null,                  -- '6:00 AM'
  end_time   text not null,                  -- '2:00 PM'
  lunch      text not null default '',       -- '9:00 AM'
  sort       int not null default 0
);

-- Mid shifts and stations (added later, so added as columns for existing installs).
alter table public.shift_types drop constraint if exists shift_types_kind_check;
alter table public.shift_types add constraint shift_types_kind_check check (kind in ('open', 'mid', 'close'));
alter table public.shift_types add column if not exists station_am text not null default '';  -- station from start until lunch
alter table public.shift_types add column if not exists station_pm text not null default '';  -- station after lunch
alter table public.staff add column if not exists stations text[] not null default '{}';      -- stations they can work; empty = any
alter table public.shift_types add column if not exists lead text not null default '';        -- e.g. 'Opening procedure' for Open 1
alter table public.staff add column if not exists can_lead boolean not null default true;      -- false = never on a lead shift (Open 1, Close 10)
alter table public.staff add column if not exists work_days int[] not null default '{}';        -- weekdays they always work unless they asked off; 0 = Sunday
alter table public.staff add column if not exists no_shifts jsonb not null default '{}'::jsonb;  -- shifts they can't work on a weekday: {"1": ["close"]} = no closes on Mondays

create table if not exists public.days (
  date       date primary key,
  month      text not null,                  -- schedule month this day belongs to, 'YYYY-MM'
  shifts     jsonb not null default '{}'::jsonb,  -- { "Shaw": "Close 10", "Jenny": "OFF", ... }
  events     text[] not null default '{}',
  closed     boolean not null default false,
  banner     text not null default '',
  unfilled   text[] not null default '{}',   -- shift labels that need someone to cover them
  updated_at timestamptz not null default now()
);
create index if not exists days_month_idx on public.days (month);
-- One-day station changes: { "Open 2": { "am": "Starter", "pm": "Pro shop" } }
alter table public.days add column if not exists stations jsonb not null default '{}'::jsonb;

-- A month stays a draft (hidden from staff) until a manager publishes it.
create table if not exists public.months (
  month     text primary key,                -- 'YYYY-MM'
  published boolean not null default false
);
-- Months that already existed before drafts were added stay visible to staff.
insert into public.months (month, published)
  select distinct month, true from public.days
on conflict (month) do nothing;

create table if not exists public.requests (
  id          uuid primary key default gen_random_uuid(),
  type        text not null check (type in ('swap', 'timeoff', 'pickup')),
  date        date not null,
  from_staff  text not null,
  to_staff    text,
  slot        text,
  note        text not null default '',
  status      text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  text
);
create index if not exists requests_created_idx on public.requests (created_at desc);

-- Requests a manager enters ahead of time for future schedules (days off, or opens/closes only).
create table if not exists public.day_requests (
  id         uuid primary key default gen_random_uuid(),
  staff_name text not null,
  start_date date not null,
  end_date   date not null,
  kind       text not null check (kind in ('off', 'open', 'close')),
  note       text not null default '',
  created_at timestamptz not null default now(),
  constraint day_requests_range_chk check (end_date >= start_date)
);
create index if not exists day_requests_dates_idx on public.day_requests (start_date, end_date);

-- Rules between two people, set by managers in the app (Preferences card > Pair rules).
--   opposite = on days both work, one opens and the other closes
--   cover    = never both off on the same day (except a day both always have off)
--   same     = on days both work, the same kind of shift (both open, both close or both mid)
create table if not exists public.pair_rules (
  id         uuid primary key default gen_random_uuid(),
  person_a   text not null,
  person_b   text not null,
  kind       text not null check (kind in ('opposite', 'same', 'cover')),
  created_at timestamptz not null default now(),
  unique (person_a, person_b, kind)
);

alter table public.pair_rules drop constraint if exists pair_rules_kind_check;
alter table public.pair_rules add constraint pair_rules_kind_check check (kind in ('opposite', 'same', 'cover'));

-- App settings managers change in the app, e.g. busy_order = weekdays from busiest to quietest
-- ([6,5,0,4,1,2,3] = Sat, Fri, Sun, Thu, Mon, Tue, Wed). Fill draft takes shortages from the quietest days first.
create table if not exists public.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------- Who is signed in ----------

create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff
    where active and role = 'manager' and lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

create or replace function public.my_name() returns text
language sql stable security definer set search_path = public as $$
  select name from staff
    where active and lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1;
$$;

-- ---------- Row level security ----------
-- Staff don't sign in: anyone with the link can read the schedule and send a request.
-- Only signed-in managers (matched by email on the staff list) can change anything.

alter table public.staff       enable row level security;
alter table public.shift_types enable row level security;
alter table public.days        enable row level security;
alter table public.requests    enable row level security;
alter table public.months      enable row level security;
alter table public.day_requests enable row level security;
alter table public.pair_rules  enable row level security;
alter table public.settings    enable row level security;

-- The public can read staff names and roles, but never their emails.
revoke select on public.staff from anon;
grant select (id, name, role, on_schedule, active, sort) on public.staff to anon;

drop policy if exists staff_read on public.staff;
create policy staff_read on public.staff for select to anon, authenticated using (true);
drop policy if exists staff_write on public.staff;
create policy staff_write on public.staff for all to authenticated using (public.is_manager()) with check (public.is_manager());

drop policy if exists types_read on public.shift_types;
create policy types_read on public.shift_types for select to anon, authenticated using (true);
drop policy if exists types_write on public.shift_types;
create policy types_write on public.shift_types for all to authenticated using (public.is_manager()) with check (public.is_manager());

-- Schedule requests are managers-only (staff can't see them).
drop policy if exists settings_all on public.settings;
create policy settings_all on public.settings for all to authenticated using (public.is_manager()) with check (public.is_manager());

drop policy if exists pairs_all on public.pair_rules;
create policy pairs_all on public.pair_rules for all to authenticated using (public.is_manager()) with check (public.is_manager());

drop policy if exists dayreq_all on public.day_requests;
create policy dayreq_all on public.day_requests for all to authenticated using (public.is_manager()) with check (public.is_manager());

drop policy if exists months_read on public.months;
create policy months_read on public.months for select to anon, authenticated using (published or public.is_manager());
drop policy if exists months_write on public.months;
create policy months_write on public.months for all to authenticated using (public.is_manager()) with check (public.is_manager());

drop policy if exists days_read on public.days;
create policy days_read on public.days for select to anon, authenticated
  using (public.is_manager() or exists (select 1 from public.months m where m.month = days.month and m.published));
drop policy if exists days_write on public.days;
create policy days_write on public.days for all to authenticated using (public.is_manager()) with check (public.is_manager());

drop policy if exists req_read on public.requests;
create policy req_read on public.requests for select to anon, authenticated using (true);
drop policy if exists req_insert on public.requests;
create policy req_insert on public.requests for insert to anon, authenticated
  with check (
    status = 'pending' and decided_at is null and decided_by is null
    and char_length(note) <= 200
    and exists (select 1 from public.staff s where s.active and s.on_schedule and s.name = from_staff)
    and (to_staff is null or exists (select 1 from public.staff s where s.active and s.on_schedule and s.name = to_staff))
  );
drop policy if exists req_delete on public.requests;
create policy req_delete on public.requests for delete to authenticated using (public.is_manager());
drop policy if exists req_update on public.requests;
create policy req_update on public.requests for update to authenticated
  using (public.is_manager()) with check (public.is_manager());

drop function if exists public.is_staff();

-- ---------- Actions (run as one transaction each) ----------

-- Change one person's shift on one day.
create or replace function public.set_shift(p_date date, p_name text, p_label text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Only managers can change shifts'; end if;
  update days
     set shifts = shifts || jsonb_build_object(p_name, p_label),
         unfilled = array_remove(unfilled, p_label),
         updated_at = now()
   where date = p_date;
  if not found then raise exception 'That day is not on the schedule'; end if;
end $$;

-- Approve or deny a request. Approving updates the schedule in the same transaction.
create or replace function public.decide_request(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  r requests;
  d days;
  a text;
  b text;
begin
  if not public.is_manager() then raise exception 'Only managers can approve requests'; end if;
  select * into r from requests where id = p_id for update;
  if not found or r.status <> 'pending' then raise exception 'That request is no longer waiting'; end if;

  if p_approve then
    select * into d from days where date = r.date for update;
    if not found then raise exception 'That day is not on the schedule'; end if;
    a := coalesce(d.shifts ->> r.from_staff, 'OFF');

    if r.type = 'swap' then
      b := coalesce(d.shifts ->> r.to_staff, 'OFF');
      update days set shifts = shifts || jsonb_build_object(r.from_staff, b, r.to_staff, a), updated_at = now()
       where date = r.date;
    elsif r.type = 'timeoff' then
      update days
         set shifts = shifts || jsonb_build_object(r.from_staff, 'OFF'),
             unfilled = case when a ~* '^(open|mid|close)' then array_append(unfilled, a) else unfilled end,
             updated_at = now()
       where date = r.date;
    else -- pickup
      if not (r.slot = any (d.unfilled)) then raise exception 'That shift is already covered'; end if;
      update days
         set shifts = shifts || jsonb_build_object(r.from_staff, r.slot),
             unfilled = array_remove(unfilled, r.slot),
             updated_at = now()
       where date = r.date;
    end if;
  end if;

  update requests
     set status = case when p_approve then 'approved' else 'denied' end,
         decided_at = now(),
         decided_by = public.my_name()
   where id = p_id;
end $$;

-- Create every day of a month with everyone on the schedule set to OFF.
create or replace function public.create_month(p_month text) returns void
language plpgsql security definer set search_path = public as $$
declare
  first_day date;
  everyone jsonb;
begin
  if not public.is_manager() then raise exception 'Only managers can create months'; end if;
  if p_month !~ '^\d{4}-\d{2}$' then raise exception 'Month must look like 2027-01'; end if;
  first_day := to_date(p_month || '-01', 'YYYY-MM-DD');
  insert into months (month, published) values (p_month, false) on conflict (month) do nothing;
  select coalesce(jsonb_object_agg(name, 'OFF'), '{}'::jsonb) into everyone
    from staff where active and on_schedule;
  insert into days (date, month, shifts)
  select g::date, p_month, everyone
    from generate_series(first_day, first_day + interval '1 month' - interval '1 day', interval '1 day') g
  on conflict (date) do nothing;
end $$;

revoke all on function public.set_shift(date, text, text) from public, anon;
revoke all on function public.decide_request(uuid, boolean) from public, anon;
revoke all on function public.create_month(text) from public, anon;
grant execute on function public.set_shift(date, text, text) to authenticated;
grant execute on function public.decide_request(uuid, boolean) to authenticated;
grant execute on function public.create_month(text) to authenticated;
grant execute on function public.is_manager() to anon, authenticated;
grant execute on function public.my_name() to authenticated;

-- ---------- Live updates ----------
do $$
begin
  begin alter publication supabase_realtime add table public.days;     exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.requests; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.months;   exception when duplicate_object then null; end;
  -- staff is left out of live updates so emails are never broadcast; the app refetches it instead.
  begin alter publication supabase_realtime drop table public.staff;   exception when others then null; end;
end $$;

-- Shift times that start from a chosen month (Month > Preferences > Shift times).
-- A month uses the times saved for the latest month on or before it; months before the first
-- change keep the original times in shift_types. Everyone can read them; only managers change them.
-- Safe to re-run.
create table if not exists public.shift_times (
  from_month text not null,                     -- 'YYYY-MM': these times apply from this month on
  label      text not null references public.shift_types(label) on update cascade on delete cascade,
  start_time text not null,                     -- '6:30 AM'
  end_time   text not null,                     -- '2:30 PM'
  lunch      text not null default '',          -- '9:15 AM'
  updated_at timestamptz not null default now(),
  primary key (from_month, label)
);
alter table public.shift_times enable row level security;
drop policy if exists shift_times_read on public.shift_times;
create policy shift_times_read on public.shift_times for select to anon, authenticated using (true);
drop policy if exists shift_times_write on public.shift_times;
create policy shift_times_write on public.shift_times for all to authenticated using (public.is_manager()) with check (public.is_manager());

-- Event leads: who leads each event on a day (Month grid > tap the Events cell). Shown in red.
-- { "Ladies Ball Toss": "Abbie" }. Safe to re-run.
alter table public.days add column if not exists event_leads jsonb not null default '{}'::jsonb;

-- A set mix of shifts each week for some people (Staff dialog > Shifts each week).
-- week_mix = { "open": 3, "mid": 1, "close": 1, "close_days": [2, 3, 1], "close_pref": [2, 3] }
--   close_days = the only weekdays they close on (0 = Sunday; empty = any day); close_pref = the ones they'd rather.
-- Safe to re-run.
alter table public.staff add column if not exists week_mix jsonb;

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
