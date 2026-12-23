-- 0008_prepay_orders.sql を取り消して 0007 の状態に戻す（SQL Editor で手動実行）。
-- 注意: orders（入金・買い付け・取り消しの記録）は消える。要るなら先に書き出す。
-- 画面（main）を先に前の版へ戻してから流す。
begin;

drop policy "buyer reads own shipments" on shipments;
drop policy "buyer reads own matches" on listings;
drop function record_payment(uuid, integer, text);
drop function record_purchase(uuid);
drop function cancel_order(uuid, text);
drop table orders;

-- 0006 の approve_listing
create or replace function approve_listing(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_listing listings;
  v_want want_list;
  v_balance integer;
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

  select coalesce(sum(amount_jpy), 0) into v_balance from deposits where buyer_id = v_want.buyer_id;
  if v_balance < v_listing.price_jpy then
    raise exception '残高が不足しています';
  end if;

  update listings set status = 'approved', decided_at = now() where id = p_listing_id;
  update want_list set status = 'matched', updated_at = now() where id = v_want.id;
  insert into deposits (buyer_id, amount_jpy, reason, listing_id)
    values (v_want.buyer_id, -v_listing.price_jpy, 'consume', p_listing_id);
end;
$$;

-- 0007 の record_shipment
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
  v_listing listings;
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

  select * into v_listing from listings where id = p_listing_id for update;
  if v_listing is null then
    raise exception '指値が見つかりません';
  end if;
  if v_listing.status <> 'approved' then
    raise exception '承認済みの指値だけ発送を記録できます';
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

alter table listings drop column fee_jpy;

commit;
