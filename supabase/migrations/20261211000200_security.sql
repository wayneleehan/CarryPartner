-- T3 security：realtime 私有頻道授權、storage `images` bucket 與 policy。
-- （auth 設定在 supabase/config.toml；provider 閘門在 T1 的 guard trigger 與 app.require_me()。）
-- 約定見 docs/backend-plan-supabase.md §1.5、§1.6、§3.2、§3.5。

-- ------------------------------------------------------------
-- policy 用的帳號判斷：通過 app.is_allowed_auth_user，且有啟用中的 profile。
-- 停用（is_active=false）的帳號 require_me() 會 401，realtime／storage 也要一併擋下。
-- ------------------------------------------------------------
create or replace function app.is_active_auth_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_allowed_auth_user(auth.uid())
     and exists (select 1 from public.profiles p where p.auth_user_id = auth.uid() and p.is_active)
$$;
revoke all on function app.is_active_auth_user() from public, anon;
grant execute on function app.is_active_auth_user() to authenticated;

-- 每位使用者在 images bucket 自己資料夾內的物件數（上傳配額用）。
-- SECURITY DEFINER：不受 storage.objects 自身 RLS 影響，且只數 auth.uid() 自己的資料夾。
create or replace function app.own_image_count() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from storage.objects o
   where o.bucket_id = 'images' and (storage.foldername(o.name))[1] = auth.uid()::text
$$;
revoke all on function app.own_image_count() from public, anon;
grant execute on function app.own_image_count() to authenticated;

-- ------------------------------------------------------------
-- realtime.messages：只允許讀自己的 user:<profile_id> broadcast 頻道
-- ------------------------------------------------------------
-- Realtime 在 client 訂閱 private channel 時，會在設定 realtime.topic 之後以該使用者身分檢查這條 select policy。
-- 刻意不建立任何 insert policy：client 不能自行廣播，只有 DB 端 realtime.send 能送（威脅 #6）。
-- (select ...) 包裝讓 planner 只算一次（initPlan 快取）。
-- realtime.messages 的 RLS 由 Supabase 預設開啟（postgres 不是 owner，不在這裡 alter）。
drop policy if exists "user_topic_broadcast_read" on realtime.messages;
create policy "user_topic_broadcast_read" on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and (select app.is_active_auth_user())
    and realtime.topic() = 'user:' || (select app.current_profile_id())::text
  );

-- ------------------------------------------------------------
-- storage：images bucket（本機與雲端一致）
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('images', 'images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 路徑規則：<auth.uid()>/<uuid>.(jpg|jpeg|png|webp)，與 frontend uploads.ts 產生的路徑一致；
-- insert／update 的 with check 以 regex 強制（擋 ../、巢狀路徑、其他副檔名）。select／delete 只限自己的資料夾。
-- 公開讀取走 public URL，不需要 select policy；
-- 這裡的 select policy 只讓使用者列出自己資料夾（upsert、list 需要）。
drop policy if exists "images_select_own" on storage.objects;
create policy "images_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select app.is_active_auth_user())
  );

drop policy if exists "images_insert_own" on storage.objects;
create policy "images_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$')
    and (select app.is_active_auth_user())
    and (select app.own_image_count()) < 200
  );

drop policy if exists "images_update_own" on storage.objects;
create policy "images_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select app.is_active_auth_user())
  )
  with check (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$')
    and (select app.is_active_auth_user())
  );

drop policy if exists "images_delete_own" on storage.objects;
create policy "images_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select app.is_active_auth_user())
  );
