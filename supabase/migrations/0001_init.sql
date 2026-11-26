-- Track B1: 初期スキーマ（5テーブル）
-- profiles / want_list / listings / deposits / shipments

create extension if not exists "pgcrypto";

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'buyer')) default 'buyer',
  display_name text not null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table want_list (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references profiles(id) on delete cascade,
  card_name text not null,
  psa_grade int not null check (psa_grade between 1 and 10),
  target_price_jpy integer not null check (target_price_jpy >= 0),
  status text not null check (status in ('open', 'matched', 'cancelled')) default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table listings (
  id uuid primary key default gen_random_uuid(),
  want_list_id uuid references want_list(id) on delete set null,
  submitted_by uuid not null references profiles(id) on delete cascade,
  psa_cert_number text not null,
  photo_url text not null,
  price_jpy integer not null check (price_jpy >= 0),
  status text not null check (status in ('pending', 'approved', 'rejected')) default 'pending',
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table deposits (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references profiles(id) on delete cascade,
  amount_jpy integer not null,
  amount_eur numeric(10, 2),
  reason text not null check (reason in ('deposit', 'consume', 'refund')),
  listing_id uuid references listings(id) on delete set null,
  created_at timestamptz not null default now()
);

create table shipments (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings(id) on delete cascade,
  tracking_number text,
  carrier text,
  status text not null check (status in ('packed', 'shipped', 'delivered')) default 'packed',
  shipped_at timestamptz,
  created_at timestamptz not null default now()
);

alter table profiles enable row level security;
alter table want_list enable row level security;
alter table listings enable row level security;
alter table deposits enable row level security;
alter table shipments enable row level security;

create policy "own profile" on profiles for select using (auth.uid() = id);
create policy "buyer own want_list" on want_list for all using (auth.uid() = buyer_id);
create policy "buyer own listings" on listings for select using (auth.uid() = submitted_by);
create policy "buyer own deposits" on deposits for select using (auth.uid() = buyer_id);

-- shortcut: no admin-wide RLS policy yet (admin reads use the Supabase service role key for now),
-- when B2 認証 implements an admin role check, add "admin sees all" policies per table.
