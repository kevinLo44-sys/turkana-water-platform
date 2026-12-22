-- Sample-only pump status, SMS fault reports and M-Pesa reference logs.
-- Do not load real TUWASCO, customer or staff records. Kenya Data Protection Act 2019.

create table public.pump_statuses (
  id text primary key,
  asset_id text not null,
  status text not null,
  panel_notes text not null default '',
  hours_run_today double precision,
  last_checked_by text not null default '',
  last_checked_at timestamptz,
  status_since timestamptz not null default now(),
  source text not null default 'manual',
  notes text not null default '',
  created_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create table public.sms_reports (
  id text primary key,
  reference text not null,
  body text not null,
  keyword text,
  location_text text not null default '',
  zone_id text,
  asset_id text,
  latitude double precision not null,
  longitude double precision not null,
  sender_hash text not null,
  sender_last3 text not null,
  received_at timestamptz not null,
  status text not null default 'pending',
  fault_id text,
  review_notes text not null default '',
  created_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1
);

create table public.payments (
  id text primary key,
  asset_id text,
  zone_id text,
  mpesa_code text not null,
  amount_kes double precision not null,
  paid_on date not null,
  purpose text not null,
  notes text not null default '',
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1,
  constraint payments_mpesa_code_format check (mpesa_code ~ '^[A-Z0-9]{10}$')
);

create unique index payments_mpesa_code_uidx on public.payments (mpesa_code) where deleted_at is null;
create index pump_statuses_updated_at_idx on public.pump_statuses (updated_at);
create index sms_reports_updated_at_idx on public.sms_reports (updated_at);
create index sms_reports_status_idx on public.sms_reports (status, received_at);
create index payments_updated_at_idx on public.payments (updated_at);
create index payments_paid_on_idx on public.payments (paid_on);

create trigger pump_statuses_touch before insert or update on public.pump_statuses
  for each row execute function public.touch_row();
create trigger sms_reports_touch before insert or update on public.sms_reports
  for each row execute function public.touch_row();
create trigger payments_touch before insert or update on public.payments
  for each row execute function public.touch_row();

alter table public.pump_statuses enable row level security;
alter table public.sms_reports enable row level security;
alter table public.payments enable row level security;

revoke all on table public.pump_statuses from anon, public;
revoke all on table public.sms_reports from anon, public;
revoke all on table public.payments from anon, public;

grant select, insert, update on table public.pump_statuses to authenticated;
grant select, insert, update on table public.sms_reports to authenticated;
grant select, insert, update on table public.payments to authenticated;

-- Field staff may add and update pump status. Managers may edit every row.
create policy pump_statuses_select on public.pump_statuses for select to authenticated using (true);
create policy pump_statuses_insert on public.pump_statuses for insert to authenticated
  with check (public.is_manager() or auth.uid() is not null);
create policy pump_statuses_update on public.pump_statuses for update to authenticated
  using (public.is_manager() or auth.uid() is not null)
  with check (public.is_manager() or auth.uid() is not null);

-- Managers review SMS reports. Field staff may read them. The inbound webhook uses the service role.
create policy sms_reports_select on public.sms_reports for select to authenticated using (true);
create policy sms_reports_insert on public.sms_reports for insert to authenticated
  with check (public.is_manager());
create policy sms_reports_update on public.sms_reports for update to authenticated
  using (public.is_manager())
  with check (public.is_manager());

-- Field staff log payments they create. Managers may edit every payment.
create policy payments_select on public.payments for select to authenticated using (true);
create policy payments_insert on public.payments for insert to authenticated
  with check (public.is_manager() or created_by = auth.uid());
create policy payments_update on public.payments for update to authenticated
  using (public.is_manager() or created_by = auth.uid())
  with check (public.is_manager() or created_by = auth.uid());
