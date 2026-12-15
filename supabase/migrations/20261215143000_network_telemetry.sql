-- Managers are the only role that can write network history and telemetry.
-- Sample data only. Do not load real logger feeds until a processing agreement exists.

create table public.asset_edits (
  id text primary key,
  asset_id text,
  actor text not null,
  action text not null,
  before jsonb,
  after jsonb,
  created_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create table public.telemetry_readings (
  id text primary key,
  sensor_id text not null,
  recorded_at timestamptz not null,
  value double precision not null,
  unit text not null,
  created_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create index telemetry_readings_sensor_idx on public.telemetry_readings (sensor_id, recorded_at);

create trigger asset_edits_touch before insert or update on public.asset_edits
  for each row execute function public.touch_row();
create trigger telemetry_readings_touch before insert or update on public.telemetry_readings
  for each row execute function public.touch_row();

alter table public.asset_edits enable row level security;
alter table public.telemetry_readings enable row level security;

revoke all on table public.asset_edits from anon, public;
revoke all on table public.telemetry_readings from anon, public;
grant select, insert, update on table public.asset_edits to authenticated;
grant select, insert, update on table public.telemetry_readings to authenticated;

create policy asset_edits_select on public.asset_edits for select to authenticated using (true);
create policy asset_edits_write on public.asset_edits for insert to authenticated with check (public.is_manager());
create policy asset_edits_update on public.asset_edits for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy telemetry_select on public.telemetry_readings for select to authenticated using (true);
create policy telemetry_write on public.telemetry_readings for insert to authenticated with check (public.is_manager());
create policy telemetry_update on public.telemetry_readings for update to authenticated using (public.is_manager()) with check (public.is_manager());
