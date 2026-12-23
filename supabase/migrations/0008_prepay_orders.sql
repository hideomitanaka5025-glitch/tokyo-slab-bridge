-- 1件ごとの全額前払い: 承認 → 入金 → 買い付け → 発送
-- 預り金（deposits）はもう使わない。表と record_deposit は、戻せるように残す。
-- 書き込みは今までどおり security definer の関数だけ（is_admin / デモのチェックは関数の中）

-- 手数料: カード代の10%（1円未満は切り捨て）、1枚あたり最低3,000円
alter table listings add column fee_jpy integer not null
  generated always as (greatest(price_jpy / 10, 3000)) stored;

-- 承認した listing 1件に注文1つ。金額は承認した時点のものを残す（あとで手数料の決まりが変わっても動かない）
create table orders (
  listing_id uuid primary key references listings(id) on delete cascade,
  buyer_id uuid not null references profiles(id) on delete cascade,
  card_price_jpy integer not null,
  fee_jpy integer not null,
  total_jpy integer not null generated always as (card_price_jpy + fee_jpy) stored,
  received_jpy integer,
  payment_reference text,
  paid_at timestamptz,
  purchased_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason in ('buyer_request', 'unpaid', 'sold_out', 'damaged', 'wrong_card')),
  refunded_jpy integer,
  created_at timestamptz not null default now(),
  check ((paid_at is null) = (received_jpy is null)),
  check (received_jpy >= total_jpy),
  check (purchased_at is null or paid_at is not null),
  check ((cancelled_at is null) = (cancel_reason is null))
);

alter table orders enable row level security;
revoke all on orders from anon, authenticated;
grant select on orders to authenticated;

create policy "buyer own orders" on orders for select using (auth.uid() = buyer_id);
create policy "admin sees all orders" on orders for select using (is_admin());
create policy "demo reads demo orders" on orders as restrictive for select to authenticated
  using (not is_demo_user() or is_demo_owner(buyer_id));

-- Buyer の画面に状態を出すため、自分の希望に見つかったカードとその発送だけ読めるようにする（却下したものは見せない）
create policy "buyer reads own matches" on listings for select using (
  status <> 'rejected'
  and exists (select 1 from want_list w where w.id = want_list_id and w.buyer_id = auth.uid())
);
create policy "buyer reads own shipments" on shipments for select using (
  exists (
    select 1 from listings l join want_list w on w.id = l.want_list_id
    where l.id = listing_id and w.buyer_id = auth.uid()
  )
);

-- すでに承認済みのものは、入金待ちの注文にする（入金したことにはしない）
insert into orders (listing_id, buyer_id, card_price_jpy, fee_jpy)
  select l.id, w.buyer_id, l.price_jpy, l.fee_jpy
  from listings l join want_list w on w.id = l.want_list_id
  where l.status = 'approved';

-- 承認: 残高は見ない。入金待ちの注文を作る
create or replace function approve_listing(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_listing listings;
  v_want want_list;
begin
  if not is_admin() then
    raise exception '管理者のみ実行できます';
  end if;
  if is_demo_user() then
    raise exception 'デモは閲覧のみです';
  end if;

  select * into v_listing from listings where id = p_listing_id for update;
  if v_listing is null then
    raise exception '指値が見つかりません';
  end if;
  if v_listing.status <> 'pending' then
    raise exception '承認待ちではありません';
  end if;
  if v_listing.want_list_id is null then
    raise exception 'Want List に結びついていません';
  end if;

  select * into v_want from want_list where id = v_listing.want_list_id for update;
  if v_want.status <> 'open' then
    raise exception 'この希望は成約済みか取り消し済みです';
  end if;

  update listings set status = 'approved', decided_at = now() where id = p_listing_id;
  update want_list set status = 'matched', updated_at = now() where id = v_want.id;
  insert into orders (listing_id, buyer_id, card_price_jpy, fee_jpy)
    values (p_listing_id, v_want.buyer_id, v_listing.price_jpy, v_listing.fee_jpy);
end;
$$;

-- 入金: 全額だけ。送料などを一緒に受け取ることがあるので、総額より多いのは通す
create or replace function record_payment(
  p_listing_id uuid,
  p_received_jpy integer,
  p_reference text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order orders;
begin
  if not is_admin() then
    raise exception '管理者のみ実行できます';
  end if;
  if is_demo_user() then
    raise exception 'デモは閲覧のみです';
  end if;

  select * into v_order from orders where listing_id = p_listing_id for update;
  if v_order.listing_id is null then
    raise exception '注文が見つかりません';
  end if;
  if v_order.cancelled_at is not null then
    raise exception '取り消した注文です';
  end if;
  if v_order.paid_at is not null then
    raise exception 'すでに入金を記録しています';
  end if;
  if p_received_jpy is null or p_received_jpy < v_order.total_jpy then
    raise exception '総額 % 円の全額を受け取ってから記録してください', v_order.total_jpy;
  end if;

  update orders set received_jpy = p_received_jpy, payment_reference = p_reference, paid_at = now()
    where listing_id = p_listing_id;
end;
$$;

-- 買い付け: 入金済みだけ
create or replace function record_purchase(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order orders;
begin
  if not is_admin() then
    raise exception '管理者のみ実行できます';
  end if;
  if is_demo_user() then
    raise exception 'デモは閲覧のみです';
  end if;

  select * into v_order from orders where listing_id = p_listing_id for update;
  if v_order.listing_id is null then
    raise exception '注文が見つかりません';
  end if;
  if v_order.cancelled_at is not null then
    raise exception '取り消した注文です';
  end if;
  if v_order.paid_at is null then
    raise exception '入金前は買い付けできません';
  end if;
  if v_order.purchased_at is not null then
    raise exception 'すでに買い付けを記録しています';
  end if;
  -- 店は Want List の画面で希望を取り消せる。買う前の取り消しは自由なので、買わずに止める
  if exists (
    select 1 from listings l join want_list w on w.id = l.want_list_id
    where l.id = p_listing_id and w.status = 'cancelled'
  ) then
    raise exception '店が希望を取り消しています。買わずに注文を取り消してください';
  end if;

  update orders set purchased_at = now() where listing_id = p_listing_id;
end;
$$;

-- 取り消し: 買う前はいつでも。買ったあとはケースの破損か型番違いだけ。入金済みなら引かずに全額を返す
create or replace function cancel_order(p_listing_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order orders;
begin
  if not is_admin() then
    raise exception '管理者のみ実行できます';
  end if;
  if is_demo_user() then
    raise exception 'デモは閲覧のみです';
  end if;
  if p_reason is null or p_reason not in ('buyer_request', 'unpaid', 'sold_out', 'damaged', 'wrong_card') then
    raise exception '取り消しの理由が不正です';
  end if;

  select * into v_order from orders where listing_id = p_listing_id for update;
  if v_order.listing_id is null then
    raise exception '注文が見つかりません';
  end if;
  if v_order.cancelled_at is not null then
    raise exception 'すでに取り消しています';
  end if;
  if v_order.purchased_at is not null and p_reason not in ('damaged', 'wrong_card') then
    raise exception '買い付けたあとに取り消せるのは、ケースの破損か型番違いだけです';
  end if;
  if v_order.paid_at is not null and p_reason = 'unpaid' then
    raise exception '入金済みの注文です';
  end if;

  update orders set cancelled_at = now(), cancel_reason = p_reason, refunded_jpy = received_jpy
    where listing_id = p_listing_id;

  -- 店の都合なら希望も閉じる。こちらの都合（売り切れなど）なら、また探せるように募集中へ戻す
  update want_list w
    set status = case when p_reason in ('buyer_request', 'unpaid') then 'cancelled' else 'open' end,
        updated_at = now()
    from listings l
    where l.id = p_listing_id and w.id = l.want_list_id and w.status = 'matched';
end;
$$;

-- 発送: 買い付け済みだけ（0007 との違いは注文の確認だけ）
create or replace function record_shipment(
  p_listing_id uuid,
  p_status text,
  p_tracking_number text default null,
  p_carrier text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order orders;
begin
  if not is_admin() then
    raise exception '管理者のみ実行できます';
  end if;
  if is_demo_user() then
    raise exception 'デモは閲覧のみです';
  end if;
  if p_status not in ('packed', 'shipped', 'delivered') then
    raise exception '状態が不正です';
  end if;

  select * into v_order from orders where listing_id = p_listing_id for update;
  if v_order.listing_id is null then
    raise exception '注文が見つかりません';
  end if;
  if v_order.cancelled_at is not null then
    raise exception '取り消した注文です';
  end if;
  if v_order.purchased_at is null then
    raise exception '買い付け前は発送を記録できません';
  end if;

  insert into shipments (listing_id, tracking_number, carrier, status, shipped_at)
    values (
      p_listing_id,
      p_tracking_number,
      p_carrier,
      p_status,
      case when p_status = 'shipped' then now() else null end
    )
    on conflict (listing_id) do update set
      tracking_number = excluded.tracking_number,
      carrier = excluded.carrier,
      status = excluded.status,
      shipped_at = case
        when excluded.status = 'shipped' and shipments.shipped_at is null then now()
        else shipments.shipped_at
      end;
end;
$$;

grant execute on function record_payment(uuid, integer, text) to authenticated;
grant execute on function record_purchase(uuid) to authenticated;
grant execute on function cancel_order(uuid, text) to authenticated;
