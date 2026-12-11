-- 自行刪除帳號：api_delete_account(p_confirm) → { keep_paths: text[] }。
-- 流程：
--   1. 確認字串必須等於本人 username（否則 422）；rate limit 3 次／小時。
--   2. 我建立（creator_id）且還有其他啟用中成員的社群：擁有權轉給最早加入的 admin，沒有 admin 就最早加入的成員
--      （排除 profiles.is_active = false 的停用帳號；role 改為 owner，creator_id 同步改掉）。
--      沒有可接手者的社群不轉移，隨帳號 cascade 刪除。
--   3. 仍存在的社群（我不是其 creator）中，由我主辦的活動（host_id）與我建立的目標（created_by）
--      轉給該社群目前的擁有者（creator），避免他人的參與者與目標進度被 cascade 刪掉。
--      不屬於任何社群的個人活動不轉移，隨帳號 cascade 刪除。
--   4. 回傳 keep_paths：轉交後仍被社群 avatar／活動 cover 引用、且位於本人 storage 資料夾（<auth uid>/…）的
--      images bucket object path；前端刪除本人圖片時必須略過這些路徑。
--   5. delete from auth.users → profiles 與其餘資料靠既有 on delete cascade／set null 清掉。
create or replace function public.api_delete_account(p_confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_uid uuid := auth.uid();
  v_username text;
  r record;
  v_new bigint;
  v_keep jsonb;
begin
  select p.username into v_username from public.profiles p where p.id = v_me;
  if p_confirm is distinct from v_username then
    perform app.fail(422, 'confirm_mismatch', '請輸入你的使用者名稱以確認刪除');
  end if;
  perform app.rate_limit(v_me, 'delete_account', 3, interval '1 hour');

  for r in select c.id from public.communities c where c.creator_id = v_me loop
    select m.user_id into v_new
    from public.community_members m
    join public.profiles p on p.id = m.user_id
    where m.community_id = r.id and m.user_id <> v_me and p.is_active
    order by (m.role = 'admin') desc, m.joined_at, m.id
    limit 1;
    if v_new is null then
      continue; -- 沒有可接手的成員：隨帳號刪除
    end if;
    -- 先移除我的成員資料（每個社群恰一個 owner 的 unique index），再指定新 owner
    delete from public.community_members m where m.community_id = r.id and m.user_id = v_me;
    update public.community_members m set role = 'owner' where m.community_id = r.id and m.user_id = v_new;
    update public.communities c set creator_id = v_new where c.id = r.id;
  end loop;

  -- 仍存在的社群（creator 不是我）：我主辦的活動、我建立的目標轉給該社群擁有者
  update public.events e set host_id = c.creator_id
  from public.communities c
  where c.id = e.community_id and e.host_id = v_me and c.creator_id <> v_me;
  update public.community_goals g set created_by = c.creator_id
  from public.communities c
  where c.id = g.community_id and g.created_by = v_me and c.creator_id <> v_me;

  -- 轉交後仍會留下的社群 avatar／活動 cover 中，位於本人資料夾的 object path
  select coalesce(jsonb_agg(distinct x.path order by x.path), '[]'::jsonb) into v_keep
  from (
    select substring(c.avatar_url from '/images/([^?#]+)') as path
    from public.communities c where c.creator_id <> v_me
    union all
    select substring(e.cover_url from '/images/([^?#]+)')
    from public.events e join public.communities c on c.id = e.community_id
    where c.creator_id <> v_me
  ) x
  where x.path like (v_uid::text || '/%');

  delete from auth.users u where u.id = v_uid;
  return jsonb_build_object('keep_paths', v_keep);
end $$;

revoke all on function public.api_delete_account(text) from public, anon;
grant execute on function public.api_delete_account(text) to authenticated;

-- 刪帳號後 auth.users 與 profile 都已不存在，但前端仍持有尚未過期的 JWT，要用它清掉本人資料夾的圖片。
-- 原本 select/delete policy 要求「有啟用中的 profile」，會讓刪帳號後的清理被 RLS 擋下。
-- 放寬成：自己的資料夾，且「沒有 profile（帳號已刪）或 profile 啟用中」。
-- 被管理員停用（profile 存在但 is_active=false）的人仍不能列出或刪除，避免審核前銷毀檢舉證據。
-- DELETE 的 WHERE 也要通過 SELECT policy，所以兩條一起改。insert/update 仍要求啟用中（security.sql）。
create or replace function app.can_manage_own_images() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
     and not exists (
       select 1 from public.profiles p
        where p.auth_user_id = auth.uid() and not p.is_active)
$$;
revoke all on function app.can_manage_own_images() from public, anon;
grant execute on function app.can_manage_own_images() to authenticated;

drop policy if exists "images_select_own" on storage.objects;
create policy "images_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select app.can_manage_own_images())
  );

drop policy if exists "images_delete_own" on storage.objects;
create policy "images_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select app.can_manage_own_images())
  );
