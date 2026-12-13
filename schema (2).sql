-- Run this in Supabase: SQL Editor > New query > Run

create table public.staff (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('owner','manager','emergency'))
);

create table public.settings (
  id int primary key default 1 check (id = 1),
  emergency_enabled boolean not null default false,
  manager_emails text[] not null default '{}'
);
insert into public.settings default values;

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  company text,
  type text not null check (type in ('customer','supplier')),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sku text,
  qty int not null default 0 check (qty >= 0),
  min_qty int not null default 0 check (min_qty >= 0),
  price numeric(12,2) not null default 0 check (price >= 0),
  created_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('stock_report','reorder_request')),
  contact_id uuid references public.contacts on delete set null,
  pdf_path text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.send_log (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  contact_id uuid,
  sent_by uuid not null,
  sent_at timestamptz not null default now()
);

-- Who may see company and client data?
-- Owners and managers always. The emergency person only while the switch is on.
create function public.is_allowed() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = auth.uid()
      and (
        s.role in ('owner','manager')
        or (s.role = 'emergency'
            and (select emergency_enabled from public.settings where id = 1))
      )
  );
$$;

create function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = auth.uid() and s.role in ('owner','manager')
  );
$$;

alter table public.staff    enable row level security;
alter table public.settings enable row level security;
alter table public.contacts enable row level security;
alter table public.products enable row level security;
alter table public.reports  enable row level security;
alter table public.send_log enable row level security;

-- Staff: you can only see your own row. Nobody can edit it from the app;
-- add staff by hand in the Supabase dashboard.
create policy "own staff row" on public.staff
  for select to authenticated using (user_id = auth.uid());

-- Settings: allowed users read, only owners/managers change (so the
-- emergency person cannot switch their own access on).
create policy "read settings" on public.settings
  for select to authenticated using (public.is_allowed());
create policy "managers update settings" on public.settings
  for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy "allowed users manage contacts" on public.contacts
  for all to authenticated using (public.is_allowed()) with check (public.is_allowed());
create policy "allowed users manage products" on public.products
  for all to authenticated using (public.is_allowed()) with check (public.is_allowed());
create policy "allowed users manage reports" on public.reports
  for all to authenticated using (public.is_allowed()) with check (public.is_allowed());

create policy "allowed users read send log" on public.send_log
  for select to authenticated using (public.is_allowed());
-- No insert policy: only the Edge Function (service role) writes to send_log.

-- Private storage bucket for PDFs
insert into storage.buckets (id, name, public) values ('reports', 'reports', false);

create policy "allowed users use report files" on storage.objects
  for all to authenticated
  using (bucket_id = 'reports' and public.is_allowed())
  with check (bucket_id = 'reports' and public.is_allowed());
