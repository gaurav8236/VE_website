-- =====================================================================
-- Vijay Enterprises – document maker: database tables for Supabase
--
-- Run this whole file once in Supabase: SQL Editor → New query → paste → Run.
-- It is safe to run again (it skips or replaces what already exists).
--
-- How it works
--   * Each table keeps the full record the website uses in the `data` column (JSON).
--   * The other columns (number, date, client, amounts…) are filled in
--     automatically from `data` by a trigger, so you can view, sort and filter
--     them in the Supabase Table Editor, and so the database can check them
--     (for example: no two tax invoices with the same number).
--   * Only people listed in `team_members` can read or change anything.
--     Everyone else, including anyone who only has the website's public key,
--     sees nothing.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Team: who may use the data
-- ---------------------------------------------------------------------
create table if not exists public.team_members (
  email      text primary key check (email = lower(email)),
  name       text not null default '',
  created_at timestamptz not null default now()
);

-- true when the signed-in user's email is in team_members
create or replace function public.is_team_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members m
    where m.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;


-- ---------------------------------------------------------------------
-- 2. Small helpers: turn text from the website into a date / number
--    ('' or bad values become NULL instead of an error)
-- ---------------------------------------------------------------------
create or replace function public.ve_date(t text)
returns date language plpgsql immutable set search_path = '' as $$
begin
  return nullif(trim(t), '')::date;
exception when others then
  return null;
end $$;

create or replace function public.ve_num(t text)
returns numeric language plpgsql immutable set search_path = '' as $$
begin
  return nullif(trim(t), '')::numeric;
exception when others then
  return null;
end $$;


-- ---------------------------------------------------------------------
-- 3. Settings (letterhead, bank, numbering, default terms) – one row
-- ---------------------------------------------------------------------
create table if not exists public.settings (
  id         text primary key default 'main' check (id = 'main'),
  data       jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create or replace function public.ve_settings_fill()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists ve_fill on public.settings;
create trigger ve_fill before insert or update on public.settings
  for each row execute function public.ve_settings_fill();


-- ---------------------------------------------------------------------
-- 4. Clients
-- ---------------------------------------------------------------------
create table if not exists public.clients (
  id         text primary key,
  data       jsonb not null check (jsonb_typeof(data) = 'object'),
  name       text not null default '',
  code       text,
  gstin      text,
  state      text,
  email      text,
  phone      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create unique index if not exists clients_name_unique on public.clients (lower(trim(name)));

create or replace function public.ve_clients_fill()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.name  := coalesce(new.data ->> 'name', '');
  new.code  := nullif(new.data ->> 'code', '');
  new.gstin := nullif(new.data ->> 'gstin', '');
  new.state := nullif(new.data ->> 'state', '');
  new.email := nullif(new.data ->> 'email', '');
  new.phone := nullif(new.data ->> 'phone', '');
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists ve_fill on public.clients;
create trigger ve_fill before insert or update on public.clients
  for each row execute function public.ve_clients_fill();


-- ---------------------------------------------------------------------
-- 5. Sales (deals): stage, payments received, exchange rate, notes
--    data.payments = [{date, kind, amount, mode, note}, …]
--    data.stageLog = [{stage, date}, …]
-- ---------------------------------------------------------------------
create table if not exists public.deals (
  id           text primary key,
  data         jsonb not null check (jsonb_typeof(data) = 'object'),
  client_name  text not null default '',
  title        text,
  stage        text not null default 'Enquiry' check (stage in (
                 'Enquiry', 'Quotation sent', 'Waiting for advance', 'Advance received', 'In progress',
                 'Ready for dispatch', 'Dispatched', 'Waiting for payment', 'Completed', 'Cancelled')),
  currency     text not null default 'INR',
  fx_rate      numeric,
  received     numeric not null default 0,   -- total of data.payments, in the sale's currency
  completed_at date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  updated_by   uuid default auth.uid()
);
create index if not exists deals_stage_idx  on public.deals (stage);
create index if not exists deals_client_idx on public.deals (client_name);

create or replace function public.ve_deals_fill()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.client_name  := coalesce(new.data ->> 'clientName', '');
  new.title        := nullif(new.data ->> 'title', '');
  new.stage        := coalesce(nullif(new.data ->> 'stage', ''), 'Enquiry');
  new.currency     := coalesce(nullif(new.data ->> 'currency', ''), 'INR');
  new.fx_rate      := public.ve_num(new.data ->> 'fxRate');
  new.completed_at := public.ve_date(new.data ->> 'completedAt');
  new.received     := coalesce((
    select sum(coalesce(public.ve_num(p ->> 'amount'), 0))
    from jsonb_array_elements(coalesce(new.data -> 'payments', '[]'::jsonb)) as p
  ), 0);
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists ve_fill on public.deals;
create trigger ve_fill before insert or update on public.deals
  for each row execute function public.ve_deals_fill();


-- ---------------------------------------------------------------------
-- 6. Documents: quotations, proforma invoices, tax invoices, packing lists, purchase orders (po)
--    data holds everything printed: client, items, charges, refs, terms…
-- ---------------------------------------------------------------------
create table if not exists public.documents (
  id          text primary key,
  data        jsonb not null check (jsonb_typeof(data) = 'object'),
  type        text not null default 'quotation' check (type in ('quotation', 'proforma', 'invoice', 'packing', 'po')),
  number      text not null default '',
  seq         integer,
  fy          text,                -- financial year, e.g. 26-27
  doc_date    date,
  client_name text,
  client_gstin text,
  currency    text,
  tax_mode    text,                -- none | igst | cgst_sgst
  grand_total numeric,             -- sent by the website (total incl. GST)
  deal_id     text references public.deals (id) on delete set null,
  source_id   text,                -- the document it was made from
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid()
);
-- the same number can't be used twice for the same kind of document
create unique index if not exists documents_type_number_unique
  on public.documents (type, number) where number <> '';
create index if not exists documents_deal_idx on public.documents (deal_id);
create index if not exists documents_date_idx on public.documents (type, doc_date);

create or replace function public.ve_documents_fill()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.type         := coalesce(nullif(new.data ->> 'type', ''), 'quotation');
  new.number       := coalesce(new.data ->> 'number', '');
  new.seq          := public.ve_num(new.data ->> 'seq')::integer;
  new.fy           := nullif(new.data ->> 'fy', '');
  new.doc_date     := public.ve_date(new.data ->> 'date');
  new.client_name  := nullif(new.data #>> '{client,name}', '');
  new.client_gstin := nullif(new.data #>> '{client,gstin}', '');
  new.currency     := nullif(new.data ->> 'currency', '');
  new.tax_mode     := nullif(new.data ->> 'taxMode', '');
  new.deal_id      := nullif(new.data ->> 'dealId', '');
  new.source_id    := nullif(new.data ->> 'sourceId', '');
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists ve_fill on public.documents;
create trigger ve_fill before insert or update on public.documents
  for each row execute function public.ve_documents_fill();


-- ---------------------------------------------------------------------
-- 7. Purchases: vendor bills and expenses, optionally linked to a sale
-- ---------------------------------------------------------------------
create table if not exists public.purchases (
  id           text primary key,
  data         jsonb not null check (jsonb_typeof(data) = 'object'),
  bill_date    date,
  vendor       text not null default '',
  vendor_gstin text,
  bill_no      text,
  description  text,
  amount       numeric not null default 0,   -- before GST, in ₹
  tax_mode     text,                         -- none | igst | cgst_sgst
  tax_rate     numeric,
  gst          numeric not null default 0,
  total        numeric not null default 0,
  paid         boolean not null default false,
  deal_id      text references public.deals (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  updated_by   uuid default auth.uid()
);
create index if not exists purchases_date_idx on public.purchases (bill_date);
create index if not exists purchases_deal_idx on public.purchases (deal_id);

create or replace function public.ve_purchases_fill()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.bill_date    := public.ve_date(new.data ->> 'date');
  new.vendor       := coalesce(new.data ->> 'vendor', '');
  new.vendor_gstin := nullif(new.data ->> 'vendorGstin', '');
  new.bill_no      := nullif(new.data ->> 'billNo', '');
  new.description  := nullif(new.data ->> 'desc', '');
  new.amount       := coalesce(public.ve_num(new.data ->> 'amount'), 0);
  new.tax_mode     := nullif(new.data ->> 'taxMode', '');
  new.tax_rate     := case when new.tax_mode = 'none' then 0 else coalesce(public.ve_num(new.data ->> 'taxRate'), 0) end;
  new.gst          := round(new.amount * new.tax_rate / 100, 2);
  new.total        := new.amount + new.gst;
  new.paid         := coalesce((new.data ->> 'paid')::boolean, false);
  new.deal_id      := nullif(new.data ->> 'dealId', '');
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists ve_fill on public.purchases;
create trigger ve_fill before insert or update on public.purchases
  for each row execute function public.ve_purchases_fill();


-- ---------------------------------------------------------------------
-- 8. Security: only team members can read or write
-- ---------------------------------------------------------------------
alter table public.team_members enable row level security;
alter table public.settings     enable row level security;
alter table public.clients      enable row level security;
alter table public.deals        enable row level security;
alter table public.documents    enable row level security;
alter table public.purchases    enable row level security;

-- team members can see the team list; add or remove people in the Table Editor
drop policy if exists "team can read team" on public.team_members;
create policy "team can read team" on public.team_members
  for select to authenticated using ((select public.is_team_member()));

drop policy if exists "team full access" on public.settings;
create policy "team full access" on public.settings
  for all to authenticated
  using ((select public.is_team_member())) with check ((select public.is_team_member()));

drop policy if exists "team full access" on public.clients;
create policy "team full access" on public.clients
  for all to authenticated
  using ((select public.is_team_member())) with check ((select public.is_team_member()));

drop policy if exists "team full access" on public.deals;
create policy "team full access" on public.deals
  for all to authenticated
  using ((select public.is_team_member())) with check ((select public.is_team_member()));

drop policy if exists "team full access" on public.documents;
create policy "team full access" on public.documents
  for all to authenticated
  using ((select public.is_team_member())) with check ((select public.is_team_member()));

drop policy if exists "team full access" on public.purchases;
create policy "team full access" on public.purchases
  for all to authenticated
  using ((select public.is_team_member())) with check ((select public.is_team_member()));

-- table permissions: nothing for visitors who are not signed in
revoke all on public.team_members, public.settings, public.clients,
              public.deals, public.documents, public.purchases from anon;
grant select on public.team_members to authenticated;
grant select, insert, update, delete on public.settings, public.clients,
              public.deals, public.documents, public.purchases to authenticated;


-- ---------------------------------------------------------------------
-- 9. Live updates: changes made on one computer show on the others
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['settings', 'clients', 'deals', 'documents', 'purchases'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 10. Add yourself (and anyone else who should use the website)
--     Change the email below to the one you will sign in with, then run.
--     Use small letters. Add more lines for more people.
-- ---------------------------------------------------------------------
insert into public.team_members (email, name) values
  ('your-email@example.com', 'Owner')
on conflict (email) do nothing;


-- ---------------------------------------------------------------------
-- 11. Item catalogue (same as supabase/update-2-catalogue.sql)
-- ---------------------------------------------------------------------
-- 2. Item catalogue: items you sell and buy often
create table if not exists public.items (
  id          text primary key,
  data        jsonb not null check (jsonb_typeof(data) = 'object'),
  name        text not null default '',
  hsn         text,
  unit        text,
  sell_rate   numeric,
  buy_rate    numeric,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid()
);

create or replace function public.ve_items_fill()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.name       := coalesce(new.data ->> 'name', '');
  new.hsn        := nullif(new.data ->> 'hsn', '');
  new.unit       := nullif(new.data ->> 'unit', '');
  new.sell_rate  := public.ve_num(new.data ->> 'sellRate');
  new.buy_rate   := public.ve_num(new.data ->> 'buyRate');
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists ve_fill on public.items;
create trigger ve_fill before insert or update on public.items
  for each row execute function public.ve_items_fill();

-- only team members can read or change it (the same rule as the other tables)
alter table public.items enable row level security;
drop policy if exists "team full access" on public.items;
create policy "team full access" on public.items
  for all to authenticated
  using ((select public.is_team_member())) with check ((select public.is_team_member()));
revoke all on public.items from anon;
grant select, insert, update, delete on public.items to authenticated;

-- live updates between computers
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'items') then
    alter publication supabase_realtime add table public.items;
  end if;
end $$;
