-- Pro Shop Schedule: standing scheduling rules. Run after schema.sql. Safe to re-run.
-- These can also be changed in the app: Month tab > Staff > tap a name.
-- days_off uses 0 = Sunday, 1 = Monday ... 6 = Saturday.

update public.staff set shift_kind = 'open', days_off = '{0}' where name in ('Jeremy', 'Abelino');
update public.staff set days_off = '{3}' where name = 'Shaw';
update public.staff set equal_share = false where name in ('Jenny', 'Shaw');

select name, shift_kind, days_off, equal_share from public.staff
 where shift_kind <> 'any' or days_off <> '{}' or not equal_share order by sort;
