-- Practice log (docs/superpowers/specs/2026-12-04-practice-log-design.md).
-- Safe to run more than once.
--
-- 1. log_entries mirrors local log entries as jsonb blobs, exactly like the
--    tables in 0001_init.sql (same RLS, trigger and index).
-- 2. A private Storage bucket holds the recordings' audio, one folder per
--    user: <userId>/<recordingId>. Each user reads and writes only their own.

do $$
declare tbl text;
begin
  foreach tbl in array array['log_entries'] loop
    execute format($f$
      create table if not exists public.%I (
        id uuid primary key,
        user_id uuid not null references auth.users(id) on delete cascade,
        data jsonb not null,
        deleted_at bigint,
        server_updated_at timestamptz not null default now()
      );
    $f$, tbl);

    execute format('alter table public.%I enable row level security;', tbl);

    execute format($f$
      drop policy if exists own_rows on public.%I;
      create policy own_rows on public.%I
        using (auth.uid() = user_id)
        with check (auth.uid() = user_id);
    $f$, tbl, tbl);

    execute format($f$
      drop trigger if exists stamp_server_updated_at on public.%I;
      create trigger stamp_server_updated_at
        before insert or update on public.%I
        for each row execute function set_server_updated_at();
    $f$, tbl, tbl);

    execute format('create index if not exists %I on public.%I (user_id, server_updated_at);',
      tbl || '_user_updated_idx', tbl);
  end loop;
end $$;

insert into storage.buckets (id, name, public)
values ('recordings', 'recordings', false)
on conflict (id) do nothing;

drop policy if exists recordings_select_own on storage.objects;
create policy recordings_select_own on storage.objects for select to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists recordings_insert_own on storage.objects;
create policy recordings_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists recordings_update_own on storage.objects;
create policy recordings_update_own on storage.objects for update to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists recordings_delete_own on storage.objects;
create policy recordings_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text);
