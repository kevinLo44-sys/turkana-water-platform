-- Sample-data schema for the Turkana Water pilot.
-- Soft deletes (deleted_at) and updated_at support last-write-wins sync.

create extension if not exists pgcrypto with schema extensions;

create type public.user_role as enum ('field_staff', 'manager');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'field_staff',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.touch_row()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at = coalesce(new.created_at, now());
    new.updated_at = coalesce(new.updated_at, now());
    new.version = coalesce(new.version, 1);
  else
    new.updated_at = now();
    new.version = coalesce(old.version, 0) + 1;
    new.created_at = old.created_at;
    new.created_by = old.created_by;
  end if;
  return new;
end;
$$;

create or replace function public.is_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'manager'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role)
  values (
    new.id,
    case
      when new.raw_user_meta_data->>'role' = 'manager' then 'manager'::public.user_role
      else 'field_staff'::public.user_role
    end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.zones (
  id text primary key,
  name text not null,
  polygon jsonb not null default '[]'::jsonb,
  notes text not null default '',
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create table public.assets (
  id text primary key,
  type text not null,
  name text not null,
  zone_id text,
  status text not null,
  geometry jsonb not null,
  attributes jsonb not null default '{}'::jsonb,
  notes text not null default '',
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create table public.sources (
  id text primary key,
  asset_id text references public.assets (id),
  name text not null,
  zone_id text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create table public.faults (
  id text primary key,
  kind text not null,
  description text not null,
  priority text not null,
  status text not null,
  asset_id text,
  zone_id text,
  latitude double precision not null,
  longitude double precision not null,
  photo_path text,
  crew text,
  reported_at timestamptz not null,
  closed_at timestamptz,
  close_notes text not null default '',
  field_notes text not null default '',
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create table public.production_logs (
  id text primary key,
  source_id text not null,
  log_date date not null,
  meter_reading_m3 double precision,
  volume_m3 double precision not null,
  pump_hours double precision,
  water_level_m double precision,
  energy_source text not null,
  notes text not null default '',
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create table public.monthly_balances (
  id text primary key,
  month text not null,
  zone_id text,
  system_input_m3 double precision not null,
  billed_authorised_m3 double precision not null,
  notes text not null default '',
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create table public.permits (
  id text primary key,
  source_id text not null,
  permit_number text not null,
  holder text not null,
  permitted_daily_m3 double precision not null,
  issued_date date not null,
  expiry_date date not null,
  notes text not null default '',
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create table public.photos (
  id text primary key,
  fault_id text not null references public.faults (id),
  storage_path text not null,
  content_type text not null default 'image/jpeg',
  created_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create index faults_updated_at_idx on public.faults (updated_at);
create index production_logs_updated_at_idx on public.production_logs (updated_at);
create index assets_updated_at_idx on public.assets (updated_at);
create index zones_updated_at_idx on public.zones (updated_at);
create index permits_updated_at_idx on public.permits (updated_at);
create index monthly_balances_updated_at_idx on public.monthly_balances (updated_at);
create index sources_updated_at_idx on public.sources (updated_at);
create index photos_updated_at_idx on public.photos (updated_at);

create or replace function public.sync_source_from_asset()
returns trigger
language plpgsql
as $$
begin
  if new.type = 'borehole' then
    insert into public.sources (id, asset_id, name, zone_id, created_by, created_at, updated_at, deleted_at, version)
    values (new.id, new.id, new.name, new.zone_id, new.created_by, new.created_at, new.updated_at, new.deleted_at, new.version)
    on conflict (id) do update set
      name = excluded.name,
      zone_id = excluded.zone_id,
      deleted_at = excluded.deleted_at,
      updated_at = excluded.updated_at,
      version = excluded.version;
  end if;
  return new;
end;
$$;

create trigger assets_touch before insert or update on public.assets
  for each row execute function public.touch_row();
create trigger zones_touch before insert or update on public.zones
  for each row execute function public.touch_row();
create trigger sources_touch before insert or update on public.sources
  for each row execute function public.touch_row();
create trigger faults_touch before insert or update on public.faults
  for each row execute function public.touch_row();
create trigger production_logs_touch before insert or update on public.production_logs
  for each row execute function public.touch_row();
create trigger monthly_balances_touch before insert or update on public.monthly_balances
  for each row execute function public.touch_row();
create trigger permits_touch before insert or update on public.permits
  for each row execute function public.touch_row();
create trigger photos_touch before insert or update on public.photos
  for each row execute function public.touch_row();

create trigger assets_sync_source
  after insert or update on public.assets
  for each row execute function public.sync_source_from_asset();

alter table public.profiles enable row level security;
alter table public.zones enable row level security;
alter table public.assets enable row level security;
alter table public.sources enable row level security;
alter table public.faults enable row level security;
alter table public.production_logs enable row level security;
alter table public.monthly_balances enable row level security;
alter table public.permits enable row level security;
alter table public.photos enable row level security;

revoke all on all tables in schema public from anon, public;
revoke all on table public.profiles from anon;
revoke all on table public.zones from anon;
revoke all on table public.assets from anon;
revoke all on table public.sources from anon;
revoke all on table public.faults from anon;
revoke all on table public.production_logs from anon;
revoke all on table public.monthly_balances from anon;
revoke all on table public.permits from anon;
revoke all on table public.photos from anon;

grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update on table public.zones to authenticated;
grant select, insert, update on table public.assets to authenticated;
grant select, insert, update on table public.sources to authenticated;
grant select, insert, update on table public.faults to authenticated;
grant select, insert, update on table public.production_logs to authenticated;
grant select, insert, update on table public.monthly_balances to authenticated;
grant select, insert, update on table public.permits to authenticated;
grant select, insert, update on table public.photos to authenticated;

create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_manager());

create policy profiles_update_manager on public.profiles
  for update to authenticated
  using (public.is_manager())
  with check (public.is_manager());

create policy zones_select on public.zones for select to authenticated using (true);
create policy zones_write on public.zones for insert to authenticated with check (public.is_manager());
create policy zones_update on public.zones for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy assets_select on public.assets for select to authenticated using (true);
create policy assets_write on public.assets for insert to authenticated with check (public.is_manager());
create policy assets_update on public.assets for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy sources_select on public.sources for select to authenticated using (true);
create policy sources_write on public.sources for insert to authenticated with check (public.is_manager());
create policy sources_update on public.sources for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy faults_select on public.faults for select to authenticated using (true);
create policy faults_insert on public.faults for insert to authenticated
  with check (public.is_manager() or created_by = auth.uid());
create policy faults_update on public.faults for update to authenticated
  using (public.is_manager() or created_by = auth.uid())
  with check (public.is_manager() or created_by = auth.uid());

create policy production_select on public.production_logs for select to authenticated using (true);
create policy production_insert on public.production_logs for insert to authenticated
  with check (public.is_manager() or created_by = auth.uid());
create policy production_update on public.production_logs for update to authenticated
  using (public.is_manager() or created_by = auth.uid())
  with check (public.is_manager() or created_by = auth.uid());

create policy balances_select on public.monthly_balances for select to authenticated using (true);
create policy balances_write on public.monthly_balances for insert to authenticated with check (public.is_manager());
create policy balances_update on public.monthly_balances for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy permits_select on public.permits for select to authenticated using (true);
create policy permits_write on public.permits for insert to authenticated with check (public.is_manager());
create policy permits_update on public.permits for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy photos_select on public.photos for select to authenticated using (true);
create policy photos_insert on public.photos for insert to authenticated
  with check (public.is_manager() or created_by = auth.uid());
create policy photos_update on public.photos for update to authenticated
  using (public.is_manager() or created_by = auth.uid())
  with check (public.is_manager() or created_by = auth.uid());

insert into storage.buckets (id, name, public)
values ('fault-photos', 'fault-photos', false)
on conflict (id) do nothing;

create policy fault_photos_read on storage.objects
  for select to authenticated
  using (bucket_id = 'fault-photos');

create policy fault_photos_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'fault-photos');

create policy fault_photos_update on storage.objects
  for update to authenticated
  using (bucket_id = 'fault-photos' and (owner = auth.uid() or public.is_manager()))
  with check (bucket_id = 'fault-photos' and (owner = auth.uid() or public.is_manager()));
