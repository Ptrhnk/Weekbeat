-- Calendizer sync schema (spec §9). The client (IndexedDB) is the source of
-- truth; each table mirrors a local row as a jsonb blob. RLS scopes every row to
-- its owner; the public /ics and /now endpoints read via the service role.

create extension if not exists "pgcrypto";

-- server_updated_at is stamped by the server on every write; the client pulls
-- rows changed strictly after its watermark.
create or replace function set_server_updated_at()
returns trigger language plpgsql as $$
begin
  new.server_updated_at := now();
  return new;
end;
$$;

do $$
declare tbl text;
begin
  foreach tbl in array array['templates', 'routines', 'instances'] loop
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

-- Public read paths (/ics, /now) look a routine up by its rotatable publicToken.
create index if not exists routines_public_token_idx
  on public.routines ((data->>'publicToken'));
