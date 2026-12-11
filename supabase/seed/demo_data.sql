-- Track B7: ダミーデータ（20銘柄・2店）。デモ用。migrations には入れない（SQL Editor で手動実行）。
-- 価格・PSA番号・写真はすべて架空。実在の取引ではない。
-- 前提: demo-buyer@tokyoslab.test / demo-admin@tokyoslab.test が Auth と profiles にある。
-- 何度流しても同じ結果（固定 id + on conflict do nothing）。
-- 「2店」は PSA 番号の頭文字で表す: A = 店A（秋葉原）、S = 店S（新宿）。
begin;

create temp table _ids on commit drop as
select
  (select id from profiles where is_demo and role = 'buyer' limit 1) as buyer,
  (select id from profiles where is_demo and role = 'admin' limit 1) as admin;

do $$ begin
  if (select buyer from _ids) is null or (select admin from _ids) is null then
    raise exception 'デモの buyer / admin が見つかりません';
  end if;
end $$;

-- 20銘柄の Want List（PSA10・上限価格は円）
insert into want_list (id, buyer_id, card_name, psa_grade, target_price_jpy, status)
select ('00000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid,
       (select buyer from _ids), name, 10, price,
       case when n <= 3 then 'matched' else 'open' end
from (values
  (1,  'Luffy OP05-119 Leader Parallel', 180000),
  (2,  'Charizard ex SAR 201/165', 45000),
  (3,  'Pikachu ex SAR 132/106', 38000),
  (4,  'Shanks OP01-120 SEC', 52000),
  (5,  'Nami OP01-016 Parallel', 24000),
  (6,  'Zoro OP01-025 SR Parallel', 30000),
  (7,  'Ace OP02-013 Parallel', 42000),
  (8,  'Law OP01-002 Leader Parallel', 36000),
  (9,  'Mew ex SAR 205/165', 22000),
  (10, 'Umbreon VMAX SA 215/184', 160000),
  (11, 'Rayquaza VMAX SA 218/203', 120000),
  (12, 'Gengar VMAX SA 270/184', 55000),
  (13, 'Lillie Full Art SR', 90000),
  (14, 'Marnie SR 068/060', 48000),
  (15, 'Boa Hancock OP02-085 SEC', 40000),
  (16, 'Yamato OP06-022 SR', 28000),
  (17, 'Eevee Heroes Umbreon V SA', 70000),
  (18, 'Mewtwo ex SAR 150/108', 26000),
  (19, 'Kaido OP04-044 Parallel', 33000),
  (20, 'Blastoise ex SAR 200/165', 21000)
) as t(n, name, price)
on conflict (id) do nothing;

-- 預り金 150万円
insert into deposits (id, buyer_id, amount_jpy, amount_eur, reason)
select '00000000-0000-4000-8000-000000000201'::uuid, (select buyer from _ids), 1500000, 9300.00, 'deposit'
on conflict (id) do nothing;

-- 指値（listings）6件: 承認済み3（店A2・店S1）・承認待ち2・却下1
insert into listings (id, want_list_id, submitted_by, psa_cert_number, photo_url, photo_back_url, price_jpy, status, decided_at)
select ('00000000-0000-4000-8000-0000000003' || lpad(n::text, 2, '0'))::uuid,
       ('00000000-0000-4000-8000-0000000001' || lpad(w::text, 2, '0'))::uuid,
       (select admin from _ids), cert,
       'https://placehold.co/600x840/png?text=' || cert || '+front',
       'https://placehold.co/600x840/png?text=' || cert || '+back',
       price, status, case when status = 'pending' then null else now() end
from (values
  (1, 1,  'A-DEMO-0001', 175000, 'approved'),
  (2, 2,  'A-DEMO-0002',  43000, 'approved'),
  (3, 3,  'S-DEMO-0003',  36000, 'approved'),
  (4, 4,  'S-DEMO-0004',  50000, 'pending'),
  (5, 5,  'A-DEMO-0005',  23000, 'pending'),
  (6, 6,  'S-DEMO-0006',  31000, 'rejected')
) as t(n, w, cert, price, status)
on conflict (id) do nothing;

-- 承認済み3件の残高消化
insert into deposits (id, buyer_id, amount_jpy, reason, listing_id)
select ('00000000-0000-4000-8000-0000000004' || lpad(n::text, 2, '0'))::uuid,
       (select buyer from _ids), -price, 'consume',
       ('00000000-0000-4000-8000-0000000003' || lpad(n::text, 2, '0'))::uuid
from (values (1, 175000), (2, 43000), (3, 36000)) as t(n, price)
on conflict (id) do nothing;

-- 発送: 1件 delivered・1件 shipped・1件 packed
insert into shipments (id, listing_id, tracking_number, carrier, status, shipped_at)
select ('00000000-0000-4000-8000-0000000005' || lpad(n::text, 2, '0'))::uuid,
       ('00000000-0000-4000-8000-0000000003' || lpad(n::text, 2, '0'))::uuid,
       track, carrier, status, shipped
from (values
  (1, 'EJ000000001JP', 'EMS',   'delivered', now() - interval '6 days'),
  (2, '1234567890',    'DHL',   'shipped',   now() - interval '2 days'),
  (3, null,            null,    'packed',    null::timestamptz)
) as t(n, track, carrier, status, shipped)
on conflict (id) do nothing;

commit;
