-- ============================================================
-- Biogen site + dashboard schema (Supabase / Postgres)
-- Run once in the Supabase SQL editor, then paste the project URL
-- and anon key into store.js at the top of the repository.
-- ============================================================

-- Products -----------------------------------------------------
create table if not exists public.products (
  slug        text primary key,
  name_ar     text not null,
  name_en     text not null,
  cat_ar      text default '',
  cat_en      text default '',
  image       text default '',
  desc_ar     text default '',
  desc_en     text default '',
  usp_ar      text default '',
  usp_en      text default '',
  comp_ar     text[] default '{}',
  comp_en     text[] default '{}',
  coming_soon boolean default false,
  published   boolean default true,
  sort        int default 0,
  updated_at  timestamptz default now()
);

-- Site text (one row per i18n key) ------------------------------
create table if not exists public.site_text (
  key        text primary key,
  ar         text default '',
  en         text default '',
  updated_at timestamptz default now()
);

-- Row level security: anyone may read, only signed-in users write
alter table public.products  enable row level security;
alter table public.site_text enable row level security;

drop policy if exists "public read products" on public.products;
create policy "public read products" on public.products
  for select using (true);

drop policy if exists "signed in write products" on public.products;
create policy "signed in write products" on public.products
  for all to authenticated using (true) with check (true);

drop policy if exists "public read text" on public.site_text;
create policy "public read text" on public.site_text
  for select using (true);

drop policy if exists "signed in write text" on public.site_text;
create policy "signed in write text" on public.site_text
  for all to authenticated using (true) with check (true);

-- Images: create a public bucket called product-images -------------
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "public read product images" on storage.objects;
create policy "public read product images" on storage.objects
  for select using (bucket_id = 'product-images');

drop policy if exists "signed in upload product images" on storage.objects;
create policy "signed in upload product images" on storage.objects
  for insert to authenticated with check (bucket_id = 'product-images');

-- Then: Authentication > Users > add user (the dashboard login).
-- Nothing else needs configuring.

-- Table privileges -------------------------------------------------
-- New Supabase projects do not grant table privileges by default, and a
-- policy alone is not enough: without these the API answers
-- "permission denied for table products". RLS still limits what each role sees.
grant usage on schema public to anon, authenticated;
grant select on public.products  to anon;
grant select on public.site_text to anon;
grant select, insert, update, delete on public.products  to authenticated;
grant select, insert, update, delete on public.site_text to authenticated;
