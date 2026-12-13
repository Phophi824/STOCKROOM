-- Logistics add-on. Run once in Supabase: SQL Editor > New query > Run.
-- Requires the original schema.sql to have been run first.

create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  vehicle text,
  created_at timestamptz not null default now()
);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  contact_id uuid references public.contacts on delete set null,
  origin text not null,
  destination text not null,
  status text not null default 'booked'
    check (status in ('booked','in_transit','delivered','delayed')),
  driver_id uuid references public.drivers on delete set null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

-- Every status change is recorded by the database itself, so it cannot be skipped from the page.
create table public.shipment_events (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments on delete cascade,
  status text not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

create function public.log_shipment_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.shipment_events (shipment_id, status, changed_by)
    values (new.id, new.status, auth.uid());
  end if;
  return new;
end;
$$;

create trigger shipment_status_log
  after insert or update on public.shipments
  for each row execute function public.log_shipment_status();

-- Reports can now be delivery notes linked to a shipment.
alter table public.reports drop constraint if exists reports_kind_check;
alter table public.reports add constraint reports_kind_check
  check (kind in ('stock_report','reorder_request','delivery_note'));
alter table public.reports add column shipment_id uuid references public.shipments on delete set null;

alter table public.drivers         enable row level security;
alter table public.shipments       enable row level security;
alter table public.shipment_events enable row level security;

create policy "allowed users manage drivers" on public.drivers
  for all to authenticated using (public.is_allowed()) with check (public.is_allowed());
create policy "allowed users manage shipments" on public.shipments
  for all to authenticated using (public.is_allowed()) with check (public.is_allowed());
-- History is read-only for everyone; only the trigger writes to it.
create policy "allowed users read shipment history" on public.shipment_events
  for select to authenticated using (public.is_allowed());
