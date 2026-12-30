-- Staff photos for the WEB version (The Quarry's Supabase project only).
-- Only signed-in managers can add, change or remove a photo. Staff (who don't sign in) can see photos
-- but can't upload anything.
-- Run once: Dashboard > SQL Editor > New query > paste > Run. Safe to run again.

-- Where each person's photo lives (a public link to the file in Storage). Empty = show their initial.
alter table public.staff add column if not exists photo_url text;
grant select (photo_url) on public.staff to anon;

-- The folder (bucket) for the photos: anyone with the schedule link can view them, only small images.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-photos', 'staff-photos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Who may change files in it: managers only. (No rule for anon = staff can never upload or delete.)
drop policy if exists "staff photos: managers read"   on storage.objects;
drop policy if exists "staff photos: managers add"    on storage.objects;
drop policy if exists "staff photos: managers change" on storage.objects;
drop policy if exists "staff photos: managers remove" on storage.objects;

create policy "staff photos: managers read" on storage.objects for select to authenticated
  using (bucket_id = 'staff-photos' and public.is_manager());
create policy "staff photos: managers add" on storage.objects for insert to authenticated
  with check (bucket_id = 'staff-photos' and public.is_manager());
create policy "staff photos: managers change" on storage.objects for update to authenticated
  using (bucket_id = 'staff-photos' and public.is_manager()) with check (bucket_id = 'staff-photos' and public.is_manager());
create policy "staff photos: managers remove" on storage.objects for delete to authenticated
  using (bucket_id = 'staff-photos' and public.is_manager());
