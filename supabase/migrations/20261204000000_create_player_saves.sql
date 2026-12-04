-- DEMON-SNIKE · FASE 4.1
-- Borrador de migración. NO ejecutar hasta revisar y aprobar el diseño.
-- Esta migración solo define almacenamiento y controles de acceso.
-- No activa sincronización desde el juego ni modifica localStorage.

begin;

create table if not exists public.player_saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null,
  payload_version integer not null default 2 check (payload_version > 0),
  revision bigint not null default 1 check (revision > 0),
  client_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint player_saves_payload_is_object
    check (jsonb_typeof(payload) = 'object')
);

comment on table public.player_saves is
  'Demon-Snike: una copia de progreso por cuenta autenticada. El cliente conserva el guardado local.';
comment on column public.player_saves.revision is
  'Control optimista de concurrencia; el cliente no puede escribir esta columna directamente.';
comment on column public.player_saves.client_updated_at is
  'Marca temporal informativa del dispositivo; no se usa como autoridad para resolver conflictos.';

create or replace function public.touch_player_save()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
    new.created_at := old.created_at;
  else
    new.revision := 1;
    new.created_at := coalesce(new.created_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists player_saves_touch on public.player_saves;
create trigger player_saves_touch
before insert or update on public.player_saves
for each row execute function public.touch_player_save();

alter table public.player_saves enable row level security;

drop policy if exists "player_saves_select_own" on public.player_saves;
create policy "player_saves_select_own"
on public.player_saves for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "player_saves_insert_own" on public.player_saves;
create policy "player_saves_insert_own"
on public.player_saves for insert
to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "player_saves_update_own" on public.player_saves;
create policy "player_saves_update_own"
on public.player_saves for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists "player_saves_delete_own" on public.player_saves;
create policy "player_saves_delete_own"
on public.player_saves for delete
to authenticated
using (user_id = (select auth.uid()));

-- Los clientes autenticados pueden leer su fila y solicitar cambios limitados.
-- No pueden escribir user_id ajenos ni alterar revision/created_at/updated_at.
revoke all on table public.player_saves from anon, authenticated;
grant select on table public.player_saves to authenticated;
grant insert (user_id, payload, payload_version, client_updated_at)
  on public.player_saves to authenticated;
grant update (payload, payload_version, client_updated_at)
  on public.player_saves to authenticated;
grant delete on table public.player_saves to authenticated;

-- Escritura con control de concurrencia:
-- expected_revision = 0 solo permite crear si aún no existe una fila.
-- expected_revision > 0 solo actualiza si coincide con la revisión actual.
-- Si otra sesión ya cambió el progreso, devuelve conflicto (SQLSTATE 40001).
create or replace function public.save_player_progress(
  p_payload jsonb,
  p_payload_version integer,
  p_client_updated_at timestamptz,
  p_expected_revision bigint
)
returns table (revision bigint, updated_at timestamptz)
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then
    raise exception 'Se requiere una sesión autenticada'
      using errcode = '42501';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'El progreso debe ser un objeto JSON'
      using errcode = '22023';
  end if;

  if p_payload_version is null or p_payload_version < 1 then
    raise exception 'Versión de progreso no válida'
      using errcode = '22023';
  end if;

  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Revisión esperada no válida'
      using errcode = '22023';
  end if;

  insert into public.player_saves as current_save
    (user_id, payload, payload_version, client_updated_at)
  select
    auth.uid(), p_payload, p_payload_version, p_client_updated_at
  where p_expected_revision = 0
  on conflict (user_id) do update
    set payload = excluded.payload,
        payload_version = excluded.payload_version,
        client_updated_at = excluded.client_updated_at
    where current_save.revision = p_expected_revision
  returning current_save.revision, current_save.updated_at
    into revision, updated_at;

  if not found then
    raise exception 'El progreso cambió en otro dispositivo; hay que resolver el conflicto'
      using errcode = '40001';
  end if;

  return next;
end;
$$;

revoke all on function public.save_player_progress(jsonb, integer, timestamptz, bigint) from public;
revoke all on function public.save_player_progress(jsonb, integer, timestamptz, bigint) from anon;
grant execute on function public.save_player_progress(jsonb, integer, timestamptz, bigint) to authenticated;

commit;
