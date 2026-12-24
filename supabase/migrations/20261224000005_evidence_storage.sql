-- Private bucket. A file is readable only through an evidence row the reader can see.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidence', 'evidence', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

create policy evidence_read on storage.objects for select to authenticated
  using (bucket_id = 'evidence' and (
    (select private.is_prudent())
    or exists (select 1 from public.evidence e where e.storage_path = name)));

create policy evidence_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'evidence' and (select private.is_prudent()));

-- Only unattached files can be removed. There is no update policy, so files are never replaced.
create policy evidence_remove_unattached on storage.objects for delete to authenticated
  using (bucket_id = 'evidence' and (select private.is_prudent())
    and not exists (select 1 from public.evidence e where e.storage_path = name));
