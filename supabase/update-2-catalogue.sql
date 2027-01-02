-- Update 2: item catalogue (and purchase orders).
-- Run this once in Supabase → SQL Editor → New query → paste → Run.
-- It includes update 1, so you don't need to run that one as well.
-- Safe to run more than once. It changes no existing data.

-- 1. Purchase orders can be saved as documents
alter table public.documents drop constraint if exists documents_type_check;
alter table public.documents add constraint documents_type_check
  check (type in ('quotation', 'proforma', 'invoice', 'packing', 'po'));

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
