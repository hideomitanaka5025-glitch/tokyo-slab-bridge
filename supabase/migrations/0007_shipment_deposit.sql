-- Track B6: Shipment と Deposit の記録 — Admin が発送状況と預り金の動きを記録する
-- 書き込みは2つの関数経由だけ(RLS を広げない。is_admin/demo のチェックは関数の中。B5 approve_listing/reject_listing と同じ形)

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

create or replace function record_deposit(
  p_buyer_id uuid,
  p_amount_jpy integer,
  p_amount_eur numeric,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_admin() then
    raise exception '管理者のみ実行できます';
  end if;
  if is_demo_user() then
    raise exception 'デモは閲覧のみです';
  end if;
  if p_reason not in ('deposit', 'refund') then
    raise exception '預り金の記録はdepositかrefundだけです';
  end if;
  if not exists (select 1 from profiles where id = p_buyer_id and role = 'buyer') then
    raise exception 'Buyer が見つかりません';
  end if;
  if p_reason = 'deposit' and p_amount_jpy <= 0 then
    raise exception 'depositは正の金額にしてください';
  end if;
  if p_reason = 'refund' and p_amount_jpy >= 0 then
    raise exception 'refundは負の金額にしてください';
  end if;

  insert into deposits (buyer_id, amount_jpy, amount_eur, reason)
    values (p_buyer_id, p_amount_jpy, p_amount_eur, p_reason);
end;
$$;

-- 1つの listing に発送記録は1つ(record_shipment の on conflict に必要)
alter table shipments add constraint shipments_listing_id_key unique (listing_id);

grant execute on function record_shipment(uuid, text, text, text) to authenticated;
grant execute on function record_deposit(uuid, integer, numeric, text) to authenticated;
