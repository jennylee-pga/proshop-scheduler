-- Pro Shop Schedule: the pair rules that used to be built into the app. Run after schema.sql. Safe to re-run.
-- After this, add or remove pair rules in the app: Month > Preferences > Pair rules.

insert into public.pair_rules (person_a, person_b, kind) values
  ('Jeremy', 'Abelino', 'cover'),
  ('Shaw',   'Jenny',   'cover'),
  ('Shaw',   'Jenny',   'opposite')
on conflict (person_a, person_b, kind) do nothing;

select person_a, person_b, kind from public.pair_rules order by person_a, kind;
