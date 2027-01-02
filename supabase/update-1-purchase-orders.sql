-- Update 1: allow purchase orders in the documents table.
-- Run this once in Supabase → SQL Editor → New query → Run.
-- (Only needed if you created the tables before purchase orders were added.
--  It changes no data; it only lets documents of type 'po' be saved.)

alter table public.documents drop constraint if exists documents_type_check;
alter table public.documents add constraint documents_type_check
  check (type in ('quotation', 'proforma', 'invoice', 'packing', 'po'));
