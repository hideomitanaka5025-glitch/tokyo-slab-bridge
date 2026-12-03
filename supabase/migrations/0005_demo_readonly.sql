-- デモアカウント(profiles.is_demo)は閲覧だけ。店にサイトの URL を見せる前に必要。
create or replace function is_demo_user()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (select 1 from profiles where id = auth.uid() and is_demo);
$$;

create or replace function is_demo_owner(owner uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (select 1 from profiles where id = owner and is_demo);
$$;

-- 書き込みの禁止(restrictive: 既存の許可より優先して絞る)
create policy "demo no insert want_list" on want_list as restrictive for insert to authenticated with check (not is_demo_user());
create policy "demo no update want_list" on want_list as restrictive for update to authenticated using (not is_demo_user());
create policy "demo no delete want_list" on want_list as restrictive for delete to authenticated using (not is_demo_user());
create policy "demo no insert listings" on listings as restrictive for insert to authenticated with check (not is_demo_user());
create policy "demo no upload slabs" on storage.objects as restrictive for insert to authenticated with check (bucket_id <> 'slabs' or not public.is_demo_user());

-- デモ(Admin も含む)は、デモの持ち主の行しか読めない(実際の店のデータを見せない)
create policy "demo reads demo profiles" on profiles as restrictive for select to authenticated using (not is_demo_user() or is_demo);
create policy "demo reads demo want_list" on want_list as restrictive for select to authenticated using (not is_demo_user() or is_demo_owner(buyer_id));
create policy "demo reads demo listings" on listings as restrictive for select to authenticated using (not is_demo_user() or is_demo_owner(submitted_by));
create policy "demo reads demo deposits" on deposits as restrictive for select to authenticated using (not is_demo_user() or is_demo_owner(buyer_id));
create policy "demo reads demo shipments" on shipments as restrictive for select to authenticated using (
  not is_demo_user() or exists (select 1 from listings l where l.id = listing_id and is_demo_owner(l.submitted_by))
);
