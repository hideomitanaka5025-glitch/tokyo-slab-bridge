# デモ用ダミーデータ (B7)

`demo_data.sql` を Supabase の SQL Editor で流す（本番のデータを増やす作業。migrations には入れない）。

- 20銘柄の Want List、預り金150万円、指値6件（承認済3・承認待ち2・却下1）、発送3件。すべて架空。
- 「2店」は PSA 番号の頭文字（A=店A・S=店S）。
- 何度流しても二重にならない。
- 戻し方: SQL Editor で
  `delete from shipments where id::text like '00000000-0000-4000-8000-0000000005%'; delete from deposits where id::text like '00000000-0000-4000-8000-0000000004%' or id = '00000000-0000-4000-8000-000000000201'; delete from listings where id::text like '00000000-0000-4000-8000-0000000003%'; delete from want_list where id::text like '00000000-0000-4000-8000-0000000001%';`
