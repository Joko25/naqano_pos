-- ============================================================
-- NAQANO POS / BestariPOS — Omnichannel Schema (Supabase)
-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor
-- Aman dijalankan berulang kali (idempotent).
-- ============================================================

-- 1. Feature flags per Lisensi (SaaS Multi-Tenant)
alter table if exists public.licenses
  add column if not exists enable_self_service boolean not null default true,
  add column if not exists enable_delivery boolean not null default true,
  add column if not exists enable_game boolean not null default true;

-- 2. Katalog Menu Publik + Config Delivery & Ongkir
create table if not exists public.public_menus (
  store_code text primary key,
  shop_name text not null default 'NAQANO Coffee',
  shop_address text default '',
  shop_logo text default '',
  qris_number text default '',
  delivery_enabled boolean not null default true,
  game_enabled boolean not null default true,
  shop_lat double precision,
  shop_lng double precision,
  free_delivery_radius_km numeric not null default 3,
  delivery_fee numeric not null default 8000,
  max_delivery_km numeric not null default 10,
  categories jsonb not null default '[]'::jsonb,
  products jsonb not null default '[]'::jsonb,
  addons jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.public_menus
  add column if not exists delivery_enabled boolean not null default true,
  add column if not exists game_enabled boolean not null default true,
  add column if not exists shop_lat double precision,
  add column if not exists shop_lng double precision,
  add column if not exists free_delivery_radius_km numeric not null default 3,
  add column if not exists delivery_fee numeric not null default 8000,
  add column if not exists max_delivery_km numeric not null default 10;

-- 3. Pesanan Self-Service (Dine-In, Takeaway, Delivery)
create table if not exists public.self_service_orders (
  id uuid primary key default gen_random_uuid(),
  store_code text not null default 'naqano',
  order_code text not null,
  order_mode text not null default 'dine_in', -- 'dine_in' | 'takeaway' | 'delivery'
  table_no text not null default 'Takeaway',
  customer_name text not null default 'Tamu',
  customer_phone text default '',
  delivery_address text default '',
  maps_url text default '',
  distance_km numeric,
  delivery_fee numeric not null default 0,
  voucher_code text default '',
  discount_amount numeric not null default 0,
  notes text default '',
  payment_method text not null default 'cash', -- 'cash' | 'qris' | 'transfer'
  payment_status text not null default 'unpaid', -- 'unpaid' | 'claimed_paid' | 'paid'
  payment_proof text default '',
  items jsonb not null default '[]'::jsonb,
  total numeric not null default 0,
  status text not null default 'pending', -- 'pending' | 'preparing' | 'ready' | 'delivering' | 'completed' | 'canceled'
  created_at timestamptz not null default now()
);

alter table public.self_service_orders
  add column if not exists order_mode text not null default 'dine_in',
  add column if not exists customer_phone text default '',
  add column if not exists delivery_address text default '',
  add column if not exists maps_url text default '',
  add column if not exists distance_km numeric,
  add column if not exists delivery_fee numeric not null default 0,
  add column if not exists voucher_code text default '',
  add column if not exists discount_amount numeric not null default 0,
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists payment_proof text default '';

create index if not exists idx_ss_orders_store_status
  on public.self_service_orders (store_code, status, created_at desc);

-- 4. Voucher Diskon & Reward Mini-Game
create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  store_code text not null default 'naqano',
  code text not null,
  discount_type text not null default 'fixed', -- 'fixed' | 'percent'
  discount_value numeric not null default 5000,
  min_spend numeric not null default 15000,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(store_code, code)
);

-- 5. Langganan Web Push (HP Kasir / Admin)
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

-- 6. Row Level Security
alter table public.public_menus enable row level security;
alter table public.self_service_orders enable row level security;
alter table public.vouchers enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists "Public can read menus" on public.public_menus;
create policy "Public can read menus"
  on public.public_menus for select using (true);

drop policy if exists "POS can upsert menus" on public.public_menus;
create policy "POS can upsert menus"
  on public.public_menus for all using (true) with check (true);

drop policy if exists "Public can create and read orders" on public.self_service_orders;
create policy "Public can create and read orders"
  on public.self_service_orders for all using (true) with check (true);

drop policy if exists "Public can read vouchers" on public.vouchers;
create policy "Public can read vouchers"
  on public.vouchers for select using (true);

drop policy if exists "POS can manage vouchers" on public.vouchers;
create policy "POS can manage vouchers"
  on public.vouchers for all using (true) with check (true);

drop policy if exists "POS can manage push subscriptions" on public.push_subscriptions;
create policy "POS can manage push subscriptions"
  on public.push_subscriptions for all using (true) with check (true);

-- 7. Realtime publication (abaikan error jika sudah ditambahkan sebelumnya)
do $$
begin
  alter publication supabase_realtime add table public.self_service_orders;
exception
  when duplicate_object then null;
end $$;
