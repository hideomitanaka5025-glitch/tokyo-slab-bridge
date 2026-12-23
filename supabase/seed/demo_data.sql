-- Track B7: ダミーデータ（20銘柄・2店）。デモ用。migrations には入れない（SQL Editor で手動実行）。
-- 価格・PSA番号・写真・入金はすべて架空。実在の取引ではない。
-- 前提: 0008 まで流してあること。demo-buyer@tokyoslab.test / demo-admin@tokyoslab.test が Auth と profiles にある。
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

-- 20銘柄の Want List（PSA10・上限は手数料込みの円）
insert into want_list (id, buyer_id, card_name, psa_grade, target_price_jpy, status)
select ('00000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid,
       (select buyer from _ids), name, 10, price,
       case when n in (1, 2, 3, 7, 8) then 'matched' else 'open' end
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

-- 指値（listings）8件: 承認済み5（発送まで進んだ3・入金待ち1・買い付け待ち1）・承認待ち2・却下1（総額が上限を超えた例）
insert into listings (id, want_list_id, submitted_by, psa_cert_number, photo_url, photo_back_url, price_jpy, status, decided_at)
select ('00000000-0000-4000-8000-0000000003' || lpad(n::text, 2, '0'))::uuid,
       ('00000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid,
       (select admin from _ids), cert,
       'https://placehold.co/600x840/png?text=' || cert || '+front',
       'https://placehold.co/600x840/png?text=' || cert || '+back',
       price, status, now() - days * interval '1 day'
from (values
  (1, 'A-DEMO-0001', 160000, 'approved', 10),
  (2, 'A-DEMO-0002',  40000, 'approved', 6),
  (3, 'S-DEMO-0003',  34000, 'approved', 4),
  (4, 'S-DEMO-0004',  46000, 'pending',  null),
  (5, 'A-DEMO-0005',  20000, 'pending',  null),
  (6, 'S-DEMO-0006',  31000, 'rejected', 3),
  (7, 'S-DEMO-0007',  38000, 'approved', 1),
  (8, 'A-DEMO-0008',  32000, 'approved', 2)
) as t(n, cert, price, status, days)
on conflict (id) do nothing;

-- 承認済み5件の注文。7 は入金待ち、8 は入金済みで買い付け待ち、1〜3 は買い付け済み
insert into orders (listing_id, buyer_id, card_price_jpy, fee_jpy, received_jpy, payment_reference, paid_at, purchased_at, created_at)
select l.id, (select buyer from _ids), l.price_jpy, l.fee_jpy,
       case when paid is not null then l.price_jpy + l.fee_jpy end,
       case when paid is not null then 'DEMO-INV-' || lpad(n::text, 4, '0') end,
       now() - paid * interval '1 day',
       now() - purchased * interval '1 day',
       l.decided_at
from (values
  (1, 9, 8),
  (2, 5, 4),
  (3, 3, 2),
  (7, null, null),
  (8, 1, null)
) as t(n, paid, purchased)
join listings l on l.id = ('00000000-0000-4000-8000-0000000003' || lpad(n::text, 2, '0'))::uuid
on conflict (listing_id) do nothing;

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
