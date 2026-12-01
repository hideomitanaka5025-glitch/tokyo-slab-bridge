-- Track B4: Field Picker — Admin が現場でスラブを撮って listings に送る

-- 表は photo_url、裏はこの列
alter table listings add column photo_back_url text;

-- Admin だけが、自分を submitted_by にして listings を作れる
create policy "admin inserts listings" on listings for insert
  with check (is_admin() and submitted_by = auth.uid());
grant insert on listings to authenticated;

-- スラブ写真の置き場。Approval Feed で Buyer が見るので公開読み取り（ファイル名は推測できない UUID）
insert into storage.buckets (id, name, public) values ('slabs', 'slabs', true)
  on conflict (id) do nothing;

create policy "admin uploads slabs" on storage.objects for insert to authenticated
  with check (bucket_id = 'slabs' and public.is_admin());
