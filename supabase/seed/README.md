# デモ用ダミーデータ (B7)

`demo_data.sql` を Supabase の SQL Editor で流す（本番のデータを増やす作業。migrations には入れない）。先に `0008_prepay_orders.sql` まで流しておく。

- 20銘柄の Want List、指値8件（承認待ち2・却下1・承認済み5）、注文5件（入金待ち1・買い付け待ち1・買い付け済み3）、発送3件。すべて架空。
- 「2店」は PSA 番号の頭文字（A=店A・S=店S）。
- 何度流しても二重にならない。
- 戻し方: SQL Editor で
  `delete from listings where id::text like '00000000-0000-4000-8000-0000000003%'; delete from want_list where id::text like '00000000-0000-4000-8000-0000000001%';`
  （注文と発送は listings と一緒に消える）
