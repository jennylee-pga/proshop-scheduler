-- Pro Shop Schedule: lead shifts. Run after schema.sql. Safe to re-run.
-- Open 1 runs the golf shop opening procedure and Close 10 runs the closing procedure.

update public.shift_types set lead = '' where label not in ('Open 1', 'Close 10');
update public.shift_types set lead = 'Opening procedure' where label = 'Open 1';
update public.shift_types set lead = 'Closing procedure' where label = 'Close 10';

-- Jeremy and Abelino never take a lead shift. Their station limits are cleared
-- because stations are switched off in the app for now.
update public.staff set can_lead = false, stations = '{}' where name in ('Jeremy', 'Abelino');

select label, lead from public.shift_types where lead <> '';
select name, can_lead, shift_kind, days_off from public.staff where not can_lead;
