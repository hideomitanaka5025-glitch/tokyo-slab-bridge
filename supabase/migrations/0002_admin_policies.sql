-- Track B2: 認証 — admin ロールは全件参照可
-- security definer にして、profiles への自己参照ポリシーが無限再帰しないようにする

create or replace function is_admin()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from profiles where id = auth.uid() and role = 'admin'
  );
$$;

create policy "admin sees all profiles" on profiles for select using (is_admin());
create policy "admin sees all want_list" on want_list for select using (is_admin());
create policy "admin sees all listings" on listings for select using (is_admin());
create policy "admin sees all deposits" on deposits for select using (is_admin());
create policy "admin sees all shipments" on shipments for select using (is_admin());
