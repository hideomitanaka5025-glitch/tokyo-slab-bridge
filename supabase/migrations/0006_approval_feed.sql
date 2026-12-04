-- Track B5: Approval Feed — 承認で listings を確定し、残高を自動で消化する
-- 書き込みは2つの関数経由だけ(RLS を広げない。is_admin/demo のチェックは関数の中)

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

create or replace function reject_listing(p_listing_id uuid)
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

  select * into v_listing from listings where id = p_listing_id for update;
  if v_listing is null then
    raise exception '指値が見つかりません';
  end if;
  if v_listing.status <> 'pending' then
    raise exception '承認待ちではありません';
  end if;

  update listings set status = 'rejected', decided_at = now() where id = p_listing_id;
end;
$$;

grant execute on function approve_listing(uuid) to authenticated;
grant execute on function reject_listing(uuid) to authenticated;
