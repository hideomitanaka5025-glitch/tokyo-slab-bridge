-- 新しい Supabase は SQL で作ったテーブルに anon / authenticated の権限を自動で付けない。
-- RLS が行を絞るので、ログイン済み（authenticated）にアプリが使う分だけ付ける。anon には付けない。

grant select on profiles, want_list, listings, deposits, shipments to authenticated;
grant insert, update on want_list to authenticated;
