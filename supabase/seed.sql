-- Pro Shop Schedule: starting data (staff, shift times, December 2026)
-- Run after schema.sql. Safe to re-run: existing rows are left alone.

insert into public.staff (name, sort) values
  ('Shaw', 0),
  ('Jenny', 1),
  ('Abbie', 2),
  ('Nate', 3),
  ('Alex', 4),
  ('Fischer', 5),
  ('Payton', 6),
  ('Tim', 7),
  ('Mark', 8),
  ('Colby', 9),
  ('Tyler', 10),
  ('Brendan', 11),
  ('Jeremy', 12),
  ('Abelino', 13)
on conflict (name) do nothing;

insert into public.shift_types (label, kind, start_time, end_time, lunch, sort) values
  ('Open 1', 'open', '6:00 AM', '2:00 PM', '9:00 AM', 1),
  ('Open 2', 'open', '6:00 AM', '2:00 PM', '9:00 AM', 2),
  ('Open 3', 'open', '6:00 AM', '2:00 PM', '9:45 AM', 3),
  ('Open 4', 'open', '6:00 AM', '2:00 PM', '9:45 AM', 4),
  ('Open 5', 'open', '6:00 AM', '2:00 PM', '10:30 AM', 5),
  ('Close 6', 'close', '9:00 AM', '5:30 PM', '10:30 AM', 6),
  ('Close 7', 'close', '9:00 AM', '5:30 PM', '11:15 AM', 7),
  ('Close 8', 'close', '9:00 AM', '5:30 PM', '11:15 AM', 8),
  ('Close 9', 'close', '9:00 AM', '5:30 PM', '12:00 PM', 9),
  ('Close 10', 'close', '9:00 AM', '5:30 PM', '12:00 PM', 10)
on conflict (label) do nothing;

insert into public.days (date, month, shifts, events, closed, banner) values
  ('2026-11-30', '2026-12', '{"Shaw": "Close 10", "Jenny": "OFF", "Abbie": "Open 2", "Nate": "Open 3", "Alex": "Close 6", "Fischer": "Close 7", "Payton": "OFF", "Tim": "Open 4", "Mark": "OFF", "Colby": "OFF", "Tyler": "Open 5", "Brendan": "Close 8", "Jeremy": "OFF", "Abelino": "Close 9"}'::jsonb, array['Ladies Ball Toss']::text[], false, ''),
  ('2026-12-01', '2026-12', '{"Shaw": "Open 1", "Jenny": "Close 6", "Abbie": "Close 7", "Nate": "Close 8", "Alex": "OFF", "Fischer": "Open 2", "Payton": "OFF", "Tim": "OFF", "Mark": "OFF", "Colby": "OFF", "Tyler": "OFF", "Brendan": "Close 9", "Jeremy": "Open 3", "Abelino": "Open 4"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-02', '2026-12', '{"Shaw": "Close 6", "Jenny": "Open 1", "Abbie": "OFF", "Nate": "Open 2", "Alex": "Close 7", "Fischer": "Close 8", "Payton": "Open 3", "Tim": "Close 9", "Mark": "OFF", "Colby": "OFF", "Tyler": "OFF", "Brendan": "OFF", "Jeremy": "Open 4", "Abelino": "OFF"}'::jsonb, '{}'::text[], false, ''),
  ('2026-12-03', '2026-12', '{"Shaw": "Close 6", "Jenny": "OFF", "Abbie": "Open 1", "Nate": "OFF", "Alex": "Close 7", "Fischer": "OFF", "Payton": "Open 2", "Tim": "Close 8", "Mark": "OFF", "Colby": "OFF", "Tyler": "Close 10", "Brendan": "Open 3", "Jeremy": "Close 9", "Abelino": "Open 4"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-04', '2026-12', '{"Shaw": "OFF", "Jenny": "Open 5", "Abbie": "Close 6", "Nate": "Close 7", "Alex": "Open 1", "Fischer": "Close 8", "Payton": "Close 9", "Tim": "OFF", "Mark": "OFF", "Colby": "OFF", "Tyler": "Open 2", "Brendan": "OFF", "Jeremy": "Open 3", "Abelino": "Open 4"}'::jsonb, array['Ladies Ball Toss']::text[], false, ''),
  ('2026-12-05', '2026-12', '{"Shaw": "OFF", "Jenny": "Open 1", "Abbie": "OFF", "Nate": "OFF", "Alex": "OFF", "Fischer": "Open 2", "Payton": "Close 6", "Tim": "Close 7", "Mark": "OFF", "Colby": "OFF", "Tyler": "Close 8", "Brendan": "Open 3", "Jeremy": "Open 5", "Abelino": "Open 4"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-06', '2026-12', '{"Shaw": "OFF", "Jenny": "Open 3", "Abbie": "Close 6", "Nate": "Close 7", "Alex": "Open 2", "Fischer": "OFF", "Payton": "Open 3", "Tim": "Close 8", "Mark": "OFF", "Colby": "OFF", "Tyler": "Open 4", "Brendan": "Close 9", "Jeremy": "OFF", "Abelino": "OFF"}'::jsonb, '{}'::text[], false, ''),
  ('2026-12-07', '2026-12', '{"Shaw": "Close 6", "Jenny": "OFF", "Abbie": "Open 1", "Nate": "Close 7", "Alex": "Open 2", "Fischer": "Close 8", "Payton": "OFF", "Tim": "Open 3", "Mark": "OFF", "Colby": "OFF", "Tyler": "OFF", "Brendan": "Close 9", "Jeremy": "Open 4", "Abelino": "Open 5"}'::jsonb, array['Ladies Ball Toss']::text[], false, ''),
  ('2026-12-08', '2026-12', '{"Shaw": "Close 6", "Jenny": "OFF", "Abbie": "Close 7", "Nate": "OFF", "Alex": "Open 1", "Fischer": "Open 2", "Payton": "Close 8", "Tim": "OFF", "Mark": "OFF", "Colby": "OFF", "Tyler": "Close 10", "Brendan": "Close 9", "Jeremy": "Open 5", "Abelino": "Open 4"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-09', '2026-12', '{"Shaw": "OFF", "Jenny": "OFF", "Abbie": "OFF", "Nate": "Close 6", "Alex": "Open 1", "Fischer": "Close 7", "Payton": "Open 2", "Tim": "Close 8", "Mark": "OFF", "Colby": "OFF", "Tyler": "Close 9", "Brendan": "Open 4", "Jeremy": "Open 5", "Abelino": "Open 5"}'::jsonb, '{}'::text[], false, ''),
  ('2026-12-10', '2026-12', '{"Shaw": "Open 5", "Jenny": "Close 6", "Abbie": "Open 1", "Nate": "Open 2", "Alex": "OFF", "Fischer": "Close 7", "Payton": "Close 8", "Tim": "Close 9", "Mark": "OFF", "Colby": "OFF", "Tyler": "Open 3", "Brendan": "OFF", "Jeremy": "Close 10", "Abelino": "Open 4"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-11', '2026-12', '{}'::jsonb, array['Member-Member (Day 1)']::text[], false, 'Member-Member tournament'),
  ('2026-12-12', '2026-12', '{}'::jsonb, array['Member-Member (Day 2)']::text[], false, 'Member-Member tournament'),
  ('2026-12-13', '2026-12', '{"Shaw": "Close 6", "Jenny": "Open 1", "Abbie": "OFF", "Nate": "OFF", "Alex": "Open 2", "Fischer": "Open 3", "Payton": "OFF", "Tim": "Close 7", "Mark": "Close 8", "Colby": "Open 4", "Tyler": "Close 9", "Brendan": "Close 10", "Jeremy": "OFF", "Abelino": "OFF"}'::jsonb, '{}'::text[], false, ''),
  ('2026-12-14', '2026-12', '{"Shaw": "Open 1", "Jenny": "Close 6", "Abbie": "OFF", "Nate": "Open 2", "Alex": "OFF", "Fischer": "Close 10", "Payton": "Close 7", "Tim": "OFF", "Mark": "Close 8", "Colby": "Open 4", "Tyler": "Close 9", "Brendan": "OFF", "Jeremy": "Open 3", "Abelino": "Open 5"}'::jsonb, array['Ladies Ball Toss']::text[], false, ''),
  ('2026-12-15', '2026-12', '{"Shaw": "OFF", "Jenny": "Close 6", "Abbie": "OFF", "Nate": "OFF", "Alex": "OFF", "Fischer": "Open 1", "Payton": "Open 2", "Tim": "Close 7", "Mark": "OFF", "Colby": "Close 8", "Tyler": "Close 9", "Brendan": "Close 10", "Jeremy": "Open 5", "Abelino": "Open 4"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-16', '2026-12', '{"Shaw": "OFF", "Jenny": "Open 2", "Abbie": "Open 1", "Nate": "OFF", "Alex": "OFF", "Fischer": "Close 7", "Payton": "Close 8", "Tim": "OFF", "Mark": "Close 6", "Colby": "Close 9", "Tyler": "Close 10", "Brendan": "Open 3", "Jeremy": "Open 4", "Abelino": "Open 5"}'::jsonb, '{}'::text[], false, ''),
  ('2026-12-17', '2026-12', '{"Shaw": "Open 1", "Jenny": "OFF", "Abbie": "Close 6", "Nate": "Close 7", "Alex": "OFF", "Fischer": "OFF", "Payton": "Close 8", "Tim": "Open 2", "Mark": "Close 10", "Colby": "OFF", "Tyler": "OFF", "Brendan": "Close 9", "Jeremy": "Open 5", "Abelino": "Open 4"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-18', '2026-12', '{"Shaw": "Close 6", "Jenny": "Open 1", "Abbie": "Close 7", "Nate": "Close 8", "Alex": "OFF", "Fischer": "Open 2", "Payton": "OFF", "Tim": "Open 3", "Mark": "OFF", "Colby": "OFF", "Tyler": "OFF", "Brendan": "Open 4", "Jeremy": "Close 9", "Abelino": "Open 5"}'::jsonb, array['Ladies Ball Toss']::text[], false, ''),
  ('2026-12-19', '2026-12', '{"Shaw": "Open 1", "Jenny": "Close 6", "Abbie": "Open 2", "Nate": "Open 3", "Alex": "Close 7", "Fischer": "Close 8", "Payton": "OFF", "Tim": "Close 9", "Mark": "Open 4", "Colby": "Close 10", "Tyler": "OFF", "Brendan": "Open 1", "Jeremy": "OFF", "Abelino": "OFF"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-20', '2026-12', '{"Shaw": "Close 6", "Jenny": "OFF", "Abbie": "Close 7", "Nate": "Open 1", "Alex": "Open 2", "Fischer": "OFF", "Payton": "Open 3", "Tim": "Close 8", "Mark": "Open 4", "Colby": "Close 9", "Tyler": "Close 10", "Brendan": "OFF", "Jeremy": "OFF", "Abelino": "OFF"}'::jsonb, '{}'::text[], false, ''),
  ('2026-12-21', '2026-12', '{"Shaw": "Close 6", "Jenny": "Open 1", "Abbie": "Close 7", "Nate": "Open 2", "Alex": "Close 8", "Fischer": "Open 3", "Payton": "Open 4", "Tim": "Close 9", "Mark": "Close 10", "Colby": "OFF", "Tyler": "OFF", "Brendan": "OFF", "Jeremy": "OFF", "Abelino": "Open"}'::jsonb, array['Ladies Ball Toss']::text[], false, ''),
  ('2026-12-22', '2026-12', '{"Shaw": "Close 6", "Jenny": "Open 1", "Abbie": "Open 2", "Nate": "OFF", "Alex": "Close 7", "Fischer": "OFF", "Payton": "Close 8", "Tim": "Open 3", "Mark": "OFF", "Colby": "Close 9", "Tyler": "Open 4", "Brendan": "Close 8", "Jeremy": "Open 5", "Abelino": "Open"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-23', '2026-12', '{"Shaw": "OFF", "Jenny": "Open 2", "Abbie": "Close 6", "Nate": "Close 7", "Alex": "OFF", "Fischer": "OFF", "Payton": "Open 2", "Tim": "Close 8", "Mark": "Close 9", "Colby": "Open 3", "Tyler": "Open 4", "Brendan": "Open 5", "Jeremy": "Close", "Abelino": "Open"}'::jsonb, '{}'::text[], false, ''),
  ('2026-12-24', '2026-12', '{"Shaw": "Close 6", "Jenny": "OFF", "Abbie": "Open 1", "Nate": "Open 2", "Alex": "Open 3", "Fischer": "OFF", "Payton": "OFF", "Tim": "Close 7", "Mark": "Close 8", "Colby": "Open 4", "Tyler": "Close 9", "Brendan": "Close 10", "Jeremy": "Open 5", "Abelino": "Open"}'::jsonb, array['Course closes at 2:00 PM']::text[], false, ''),
  ('2026-12-25', '2026-12', '{}'::jsonb, '{}'::text[], true, 'Christmas Day · Course closed'),
  ('2026-12-26', '2026-12', '{"Shaw": "Open 1", "Jenny": "Close 10", "Abbie": "OFF", "Nate": "Open 2", "Alex": "Close 7", "Fischer": "OFF", "Payton": "Open 3", "Tim": "OFF", "Mark": "Close 8", "Colby": "Open 4", "Tyler": "Close 9", "Brendan": "Close 10", "Jeremy": "Open 5", "Abelino": "Open"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-27', '2026-12', '{"Shaw": "Open 1", "Jenny": "Close 6", "Abbie": "OFF", "Nate": "OFF", "Alex": "Open 2", "Fischer": "OFF", "Payton": "Close 7", "Tim": "Open 3", "Mark": "Open 4", "Colby": "Close 8", "Tyler": "Close 9", "Brendan": "Close 10", "Jeremy": "Open 5", "Abelino": "OFF"}'::jsonb, '{}'::text[], false, ''),
  ('2026-12-28', '2026-12', '{"Shaw": "Close 6", "Jenny": "Open 1", "Abbie": "Close 9", "Nate": "OFF", "Alex": "OFF", "Fischer": "Close 8", "Payton": "OFF", "Tim": "Open 2", "Mark": "Open 3", "Colby": "Open 4", "Tyler": "Close 10", "Brendan": "Open 5", "Jeremy": "Close 9", "Abelino": "OFF"}'::jsonb, array['Ladies Ball Toss']::text[], false, ''),
  ('2026-12-29', '2026-12', '{"Shaw": "Open 1", "Jenny": "Close 6", "Abbie": "Close 7", "Nate": "Close 10", "Alex": "Open 2", "Fischer": "Close 9", "Payton": "OFF", "Tim": "Open 3", "Mark": "Open 4", "Colby": "Open 5", "Tyler": "Close 10", "Brendan": "OFF", "Jeremy": "OFF", "Abelino": "Open"}'::jsonb, array['Men''s Ball Toss']::text[], false, ''),
  ('2026-12-30', '2026-12', '{"Shaw": "OFF", "Jenny": "Open 1", "Abbie": "Open 2", "Nate": "Close 6", "Alex": "OFF", "Fischer": "OFF", "Payton": "Open 3", "Tim": "Close 10", "Mark": "Close 7", "Colby": "Close 8", "Tyler": "Open 5", "Brendan": "Close 9", "Jeremy": "Open 4", "Abelino": "Open"}'::jsonb, '{}'::text[], false, ''),
  ('2026-12-31', '2026-12', '{"Shaw": "Open 1", "Jenny": "OFF", "Abbie": "Open 2", "Nate": "Close 6", "Alex": "Close 7", "Fischer": "Open 3", "Payton": "Close 8", "Tim": "OFF", "Mark": "Close 9", "Colby": "Open 4", "Tyler": "OFF", "Brendan": "Close 10", "Jeremy": "Open 5", "Abelino": "Open"}'::jsonb, array['Men''s Ball Toss']::text[], false, '')
on conflict (date) do nothing;
