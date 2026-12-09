-- ============================================================
-- NAQANO POS — Self-Service Customer Order Schema (Supabase)
-- Jalankan SQL ini 1x di Supabase Dashboard -> SQL Editor
-- ============================================================

-- 1. Katalog Menu Publik (disinkronkan dari Kasir / Settings)
create table if not exists public.public_menus (
  store_code text primary key,
  shop_name text not null default 'NAQANO Coffee',
  shop_address text default '',
  shop_logo text default '',
  qris_number text default '',
  categories jsonb not null default '[]'::jsonb,
  products jsonb not null default '[]'::jsonb,
  addons jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. Pesanan Self-Service dari HP Customer (/order?meja=01)
create table if not exists public.self_service_orders (
  id uuid primary key default gen_random_uuid(),
  store_code text not null default 'naqano',
  order_code text not null,
  table_no text not null default 'Takeaway',
  customer_name text not null default 'Tamu',
  notes text default '',
  payment_method text not null default 'cash', -- 'cash' | 'qris'
  payment_status text not null default 'unpaid', -- 'unpaid' | 'claimed_paid' | 'paid'
  items jsonb not null default '[]'::jsonb,
  total numeric not null default 0,
  status text not null default 'pending', -- 'pending' | 'preparing' | 'ready' | 'completed' | 'canceled'
  created_at timestamptz not null default now()
);

alter table public.self_service_orders
  add column if not exists payment_status text not null default 'unpaid';

create index if not exists idx_ss_orders_store_status
  on public.self_service_orders (store_code, status, created_at desc);

-- 3. Row Level Security (publik bisa lihat menu & buat/pantau order)
alter table public.public_menus enable row level security;
alter table public.self_service_orders enable row level security;

drop policy if exists "Public can read menus" on public.public_menus;
create policy "Public can read menus"
  on public.public_menus for select using (true);

drop policy if exists "POS can upsert menus" on public.public_menus;
create policy "POS can upsert menus"
  on public.public_menus for all using (true) with check (true);

drop policy if exists "Public can create and read orders" on public.self_service_orders;
create policy "Public can create and read orders"
  on public.self_service_orders for all using (true) with check (true);

-- 4. Aktifkan Realtime agar Kasir & Customer langsung ter-update otomatis
alter publication supabase_realtime add table public.self_service_orders;

-- 5. Langganan Web Push (HP Kasir / Admin) agar notif tembus Lock Screen
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  store_code text not null default 'naqano',
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subs_store
  on public.push_subscriptions (store_code);

alter table public.push_subscriptions enable row level security;

drop policy if exists "POS can manage push subscriptions" on public.push_subscriptions;
create policy "POS can manage push subscriptions"
  on public.push_subscriptions for all using (true) with check (true);
