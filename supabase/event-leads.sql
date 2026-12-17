-- Event leads: who leads each event on a day (Month grid > tap the Events cell). Shown in red.
-- { "Ladies Ball Toss": "Abbie" }. Safe to re-run.
alter table public.days add column if not exists event_leads jsonb not null default '{}'::jsonb;
