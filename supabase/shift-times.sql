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
