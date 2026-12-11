-- T1 core_helpers：app helper、共用 serializer、auth trigger、public.api_fetch_me。
--
-- 約定（全部任務共用，見 docs/backend-plan-supabase.md §1.3、§2.3）：
--   * 每支 public.api_* 都是 SECURITY DEFINER、set search_path = ''，第一行 `v_me bigint := app.require_me()`。
--   * app.* 對 anon／authenticated 一律不可執行；只有 app.current_profile_id()、無參數的 app.is_allowed_auth_user()／app.is_active_auth_user()
--     （以 auth.uid() 判斷，不接受任意 uuid；供 realtime.messages／storage.objects policy 使用）授權給 authenticated。
--   * 之後的 migration 若新增 app.* 函式，請自行 `revoke all on function ... from public`
--     （default privileges 不會替 app schema 收回 PUBLIC 的 execute）。
--
-- Step 4 spike（realtime.send）：app.broadcast 呼叫 realtime.send(payload, event, topic, private)。
--   本檔寫成時 Docker 無法啟動，尚未在 CLI 2.75 驗證；010_core.test.sql 內有
--   `select realtime.send('{}'::jsonb,'x','user:0',true)` 的 lives_ok 斷言，首次 `supabase test db` 時確認。
--   若該函式不存在，依計畫 §6 風險 1 處理。注意真實 realtime.send 只對失敗發 WARNING（不會拋錯），
--   所以測試另外以 to_regprocedure 檢查函式存在；若 broadcast 的筆數斷言失敗，先確認 realtime.messages
--   當天的 partition 存在，再判斷是不是 broadcast 本身壞了。

-- ------------------------------------------------------------
-- 錯誤與文字工具
-- ------------------------------------------------------------
create or replace function app.fail(p_status int, p_code text, p_detail text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = p_code, detail = p_detail, hint = p_status::text;
end $$;

-- 去除前後空白（Python str.strip 的對應）；null → ''。
create or replace function app.strip_text(p text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(coalesce(p, ''), '^\s+|\s+$', '', 'g')
$$;

-- ------------------------------------------------------------
-- 身分
-- ------------------------------------------------------------
create or replace function app.current_profile_id() returns bigint
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p where p.auth_user_id = auth.uid()
$$;

-- 已驗證 email、未刪除、未被停權，且 provider 是 google（或本機 dev flag 開啟且 email 為 @example.test）。
-- 對 Google 帳號不檢查 email 網域。uuid 版本只給 app 內部（require_me）用，不授權給 authenticated。
create or replace function app.is_allowed_auth_user(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    where u.id = p_uid
      and u.email_confirmed_at is not null
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and (
        u.raw_app_meta_data ->> 'provider' = 'google'
        or (
          exists (select 1 from app.dev_flags f where f.key = 'allow_password_login' and f.enabled)
          and u.email ~* '^[^@]+@example\.test$'
        )
      )
  )
$$;

-- policy 用：以目前 JWT 的 auth.uid() 判斷（不接受任意 uuid，避免被當成帳號狀態 oracle）。
create or replace function app.is_allowed_auth_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_allowed_auth_user(auth.uid())
$$;

-- 判斷順序（固定）：未登入或 auth.users 已無此人 401 → provider 不符 403 → 無 profile 401 → 停用 401。
create or replace function app.require_me() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id bigint;
  v_active boolean;
begin
  if v_uid is null then
    perform app.fail(401, 'unauthorized', '請先登入');
  end if;
  if not exists (select 1 from auth.users u where u.id = v_uid) then
    perform app.fail(401, 'unauthorized', '請先登入');
  end if;
  if not app.is_allowed_auth_user(v_uid) then
    perform app.fail(403, 'provider_not_allowed', '請使用 Google 帳號登入');
  end if;
  select p.id, p.is_active into v_id, v_active from public.profiles p where p.auth_user_id = v_uid;
  if v_id is null then
    perform app.fail(401, 'profile_missing', '找不到你的帳號資料，請重新登入');
  end if;
  if not v_active then
    perform app.fail(401, 'unauthorized', '請先登入');
  end if;
  return v_id;
end $$;

-- ------------------------------------------------------------
-- rate limit 與推播
-- ------------------------------------------------------------
-- 視窗內已有 p_max 筆就拒絕（第 p_max+1 次 → 429）；通過時記一筆。
create or replace function app.rate_limit(p_me bigint, p_key text, p_max int, p_window interval) returns void
language plpgsql set search_path = '' as $$
declare
  v_count int;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_me::text || ':' || p_key, 0));
  delete from app.rate_events e where e.profile_id = p_me and e.key = p_key and e.at <= now() - p_window;
  select count(*) into v_count from app.rate_events e where e.profile_id = p_me and e.key = p_key;
  if v_count >= p_max then
    perform app.fail(429, 'rate_limited', '操作太頻繁，請稍後再試');
  end if;
  insert into app.rate_events (profile_id, key) values (p_me, p_key);
end $$;

-- 對每位使用者的私有頻道 user:<profile_id> 送一則 broadcast（交易 commit 後才送出）。
create or replace function app.broadcast(p_user_ids bigint[], p_event text, p_payload jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  v_id bigint;
begin
  for v_id in select distinct u from unnest(p_user_ids) u where u is not null loop
    perform realtime.send(p_payload, p_event, 'user:' || v_id, true);
  end loop;
end $$;

-- ------------------------------------------------------------
-- 關係與可見性
-- ------------------------------------------------------------
create or replace function app.is_blocked_either(a bigint, b bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.blocks k
    where (k.blocker_id = a and k.blocked_id = b) or (k.blocker_id = b and k.blocked_id = a)
  )
$$;

create or replace function app.is_connected(a bigint, b bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.connections c
    where c.user_a_id = least(a, b) and c.user_b_id = greatest(a, b)
  )
$$;

-- 兩人之間任一方向的 pending 邀請；沒有則 null（回傳的 .id 為 null）。
create or replace function app.pending_invitation_between(a bigint, b bigint) returns public.invitations
language sql stable set search_path = '' as $$
  select i.* from public.invitations i
  where i.status = 'pending'
    and ((i.sender_id = a and i.receiver_id = b) or (i.sender_id = b and i.receiver_id = a))
  limit 1
$$;

-- self | none | pending_sent | pending_received | connected（判斷順序同 mock serializers/base.ts）
create or replace function app.connection_status(p_viewer bigint, p_target bigint) returns text
language sql stable set search_path = '' as $$
  select case
    when p_viewer = p_target then 'self'
    when app.is_connected(p_viewer, p_target) then 'connected'
    else coalesce(
      (select case when i.sender_id = p_viewer then 'pending_sent' else 'pending_received' end
         from public.invitations i
        where i.status = 'pending'
          and ((i.sender_id = p_viewer and i.receiver_id = p_target)
            or (i.sender_id = p_target and i.receiver_id = p_viewer))
        limit 1),
      'none')
  end
$$;

create or replace function app.member_role(p_cid bigint, p_uid bigint) returns text
language sql stable set search_path = '' as $$
  select m.role from public.community_members m where m.community_id = p_cid and m.user_id = p_uid
$$;

create or replace function app.is_member(p_cid bigint, p_uid bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.community_members m where m.community_id = p_cid and m.user_id = p_uid)
$$;

create or replace function app.is_community_admin(p_cid bigint, p_uid bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.community_members m
    where m.community_id = p_cid and m.user_id = p_uid and m.role in ('owner', 'admin')
  )
$$;

-- 公開社群或成員；社群不存在 → false。
create or replace function app.can_view_community_content(p_cid bigint, p_uid bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.communities c
    where c.id = p_cid and (c.visibility = 'public' or app.is_member(p_cid, p_uid))
  )
$$;

-- 獨立活動、公開社群活動、或我是該社群成員；活動不存在 → false（mock handlers/events.ts isVisible）。
create or replace function app.can_view_event(p_eid bigint, p_uid bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.events e
    where e.id = p_eid
      and (e.community_id is null or app.can_view_community_content(e.community_id, p_uid))
  )
$$;

-- ------------------------------------------------------------
-- 標籤
-- ------------------------------------------------------------
-- get_or_create：同 category、name_key=lower(strip(name)) 視為同一個標籤。
-- 檢查順序：名稱 → 類別（同 mock handlers/profile.ts）。
create or replace function app.resolve_tag(p_category text, p_name text, p_creator bigint) returns bigint
language plpgsql set search_path = '' as $$
declare
  v_name text := app.strip_text(p_name);
  v_id bigint;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 40 then
    perform app.fail(422, 'invalid_tag_name', '標籤名稱需為 1–40 字');
  end if;
  if p_category is null or p_category not in ('course', 'skill', 'sport', 'language', 'interest', 'trait', 'need') then
    perform app.fail(422, 'invalid_tag_category', '標籤類別不合法');
  end if;
  select t.id into v_id from public.tags t where t.category = p_category and t.name_key = lower(v_name);
  if v_id is not null then
    return v_id;
  end if;
  insert into public.tags (name, name_key, category, created_by)
  values (v_name, lower(v_name), p_category, p_creator)
  on conflict (category, name_key) do nothing
  returning id into v_id;
  if v_id is null then
    select t.id into v_id from public.tags t where t.category = p_category and t.name_key = lower(v_name);
  end if;
  return v_id;
end $$;

-- 貼文／社群／活動的標籤輸入（TagInput[]）：先全部驗證，再建立。
-- 順序同 mock handlers/posts.ts resolvePostTags：名稱長度 → 類別 → 去重 → 上限 10 個。
create or replace function app.resolve_tag_inputs(p_tags jsonb, p_allowed text[], p_creator bigint) returns bigint[]
language plpgsql set search_path = '' as $$
declare
  v_el jsonb;
  v_name text;
  v_cat text;
  v_key text;
  v_keys text[] := '{}';
  v_names text[] := '{}';
  v_cats text[] := '{}';
  v_ids bigint[] := '{}';
  i int;
begin
  if p_tags is null or jsonb_typeof(p_tags) = 'null' then
    return v_ids;
  end if;
  if jsonb_typeof(p_tags) <> 'array' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  for v_el in select e from jsonb_array_elements(p_tags) e loop
    if jsonb_typeof(v_el) <> 'object' then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_name := app.strip_text(v_el ->> 'name');
    if char_length(v_name) < 1 or char_length(v_name) > 40 then
      perform app.fail(422, 'invalid_tag_name', '標籤名稱長度需為 1–40 字');
    end if;
    v_cat := v_el ->> 'category';
    if v_cat is null or not (v_cat = any (p_allowed)) then
      perform app.fail(422, 'invalid_tag_category', '標籤類別不合法');
    end if;
    v_key := v_cat || ':' || lower(v_name);
    if not (v_key = any (v_keys)) then
      v_keys := v_keys || v_key;
      v_names := v_names || v_name;
      v_cats := v_cats || v_cat;
    end if;
  end loop;
  if coalesce(cardinality(v_keys), 0) > 10 then
    perform app.fail(422, 'too_many_tags', '標籤數量上限為 10 個');
  end if;
  for i in 1 .. coalesce(cardinality(v_keys), 0) loop
    v_ids := v_ids || app.resolve_tag(v_cats[i], v_names[i], p_creator);
  end loop;
  return v_ids;
end $$;

-- ------------------------------------------------------------
-- 輸入驗證與分頁
-- ------------------------------------------------------------
-- 取 body 的字串欄位：strip；缺欄位視為空字串；非字串、超過 p_max 或（不允許時）為空 → 422 validation_error。
create or replace function app.req_text(p jsonb, p_key text, p_max int, p_allow_empty boolean default false) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v jsonb := p -> p_key;
  v_text text;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    v_text := '';
  elsif jsonb_typeof(v) <> 'string' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  else
    v_text := app.strip_text(v #>> '{}');
  end if;
  if (v_text = '' and not p_allow_empty) or char_length(v_text) > p_max then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  return v_text;
end $$;

-- page≥1（預設 1）、page_size 1–50（預設 20）；非數字字串會丟 22P02（callRpc 對應 422）。
create or replace function app.page_args(p_query jsonb, out page int, out page_size int)
language plpgsql immutable set search_path = '' as $$
declare
  v_page numeric := coalesce(nullif(p_query ->> 'page', '')::numeric, 1);
  v_size numeric := coalesce(nullif(p_query ->> 'page_size', '')::numeric, 20);
begin
  page := least(greatest(floor(v_page), 1), 1000000)::int;
  page_size := least(greatest(floor(v_size), 1), 50)::int;
end $$;

create or replace function app.page_json(p_items jsonb, p_total bigint, p_page int, p_size int) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'items', coalesce(p_items, '[]'::jsonb),
    'total', p_total,
    'page', greatest(p_page, 1),
    'page_size', least(greatest(p_size, 1), 50)
  )
$$;

create or replace function app.unread_total(p_uid bigint) returns int
language sql stable set search_path = '' as $$
  select count(*)::int from public.messages m where m.receiver_id = p_uid and m.read_at is null
$$;

-- ------------------------------------------------------------
-- 共用 serializer（欄位與 src/api/types.ts 完全相同；對照 mock/serializers/base.ts、people.ts）
-- ------------------------------------------------------------
-- TagRef[]，依 tag id 遞增。
create or replace function app.tag_refs(p_tag_ids bigint[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'category', t.category) order by t.id),
    '[]'::jsonb)
  from public.tags t
  where t.id = any (p_tag_ids)
$$;

-- UserSummary；使用者不存在 → null。
create or replace function app.user_summary(p_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'nickname', p.nickname,
    'avatar_url', p.avatar_url,
    'school', p.school,
    'department', p.department,
    'grade', p.grade)
  from public.profiles p
  where p.id = p_id
$$;

-- spec §7.1：school、department、grade 皆非空，且至少 1 個非 trait 的 have，以及至少 1 個 want 或 need。
create or replace function app.profile_completed(p_id bigint) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((
    select p.school <> '' and p.department <> '' and p.grade <> ''
      and exists (
        select 1 from public.user_tags ut join public.tags t on t.id = ut.tag_id
        where ut.user_id = p.id and ut.kind = 'have' and t.category <> 'trait')
      and exists (
        select 1 from public.user_tags ut join public.tags t on t.id = ut.tag_id
        where ut.user_id = p.id and (ut.kind = 'want' or t.category = 'need'))
    from public.profiles p
    where p.id = p_id
  ), false)
$$;

-- UserCard（match 固定 null，由呼叫端另行填入）。
-- have_tags＝kind have 且非 trait；want_tags＝kind want 且非 need；trait_tags／need_tags 依類別；皆依 tag id 遞增。
create or replace function app.user_card(p_viewer bigint, p_target bigint) returns jsonb
language sql stable set search_path = '' as $$
  select app.user_summary(p.id) || jsonb_build_object(
    'have_tags', app.tag_refs(array(
      select ut.tag_id from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = p.id and ut.kind = 'have' and t.category <> 'trait')),
    'want_tags', app.tag_refs(array(
      select ut.tag_id from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = p.id and ut.kind = 'want' and t.category <> 'need')),
    'trait_tags', app.tag_refs(array(
      select ut.tag_id from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = p.id and t.category = 'trait')),
    'need_tags', app.tag_refs(array(
      select ut.tag_id from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = p.id and t.category = 'need')),
    'collab_modes', to_jsonb(p.collab_modes),
    'time_slots', to_jsonb(p.time_slots),
    'match', null,
    'is_saved', exists (select 1 from public.saved_users s where s.user_id = p_viewer and s.target_id = p.id),
    'connection_status', app.connection_status(p_viewer, p.id))
  from public.profiles p
  where p.id = p_target
$$;

-- Me；email 取自 auth.users。
create or replace function app.me_json(p_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select app.user_summary(p.id) || jsonb_build_object(
    'email', coalesce(u.email, ''),
    'bio', p.bio,
    'collab_modes', to_jsonb(p.collab_modes),
    'time_slots', to_jsonb(p.time_slots),
    'created_at', to_jsonb(p.created_at),
    'profile_completed', app.profile_completed(p.id))
  from public.profiles p
  join auth.users u on u.id = p.auth_user_id
  where p.id = p_id
$$;

-- ------------------------------------------------------------
-- auth.users trigger
-- ------------------------------------------------------------
-- BEFORE INSERT：provider 不是 google（且 dev flag 未開）→ 拒絕。隨 migration 部署，不依賴 dashboard。
create or replace function app.guard_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- dev flag 路徑額外要求 email 是 @example.test，避免 seed 誤套用到雲端時，真實 email 也能建出密碼帳號。
  if coalesce(new.raw_app_meta_data ->> 'provider', '') <> 'google'
     and not (
       exists (select 1 from app.dev_flags f where f.key = 'allow_password_login' and f.enabled)
       and coalesce(new.email, '') ~* '^[^@]+@example\.test$'
     ) then
    raise exception 'provider_not_allowed';
  end if;
  return new;
end $$;

-- AFTER INSERT：建立 profile。
-- username（隱私）：不從 email 推導（local part 可能是學號或個人帳號）。
--   raw_app_meta_data.username 有值（只有 seed 與 tests.create_user 會設，client 無法寫 app_metadata）→ 照用，
--   格式不符或重複就讓整個建立失敗；否則產生 u_ + 8 碼隨機小寫 hex，撞名時重試。
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_given text := nullif(app.strip_text(new.raw_app_meta_data ->> 'username'), '');
  v_username text;
  v_nickname text;
  v_avatar text;
  v_dev boolean;
  v_seed_id bigint;
  v_try int := 0;
begin
  if v_given is not null and v_given !~ '^[a-z0-9_]{3,30}$' then
    raise exception 'invalid_username';
  end if;
  v_username := coalesce(v_given, 'u_' || lpad(to_hex(floor(random() * 4294967296)::bigint), 8, '0'));

  -- nickname：full_name（或 name），strip 後截到 30 字；空值用 username
  v_nickname := app.strip_text(new.raw_user_meta_data ->> 'full_name');
  if v_nickname = '' then
    v_nickname := app.strip_text(new.raw_user_meta_data ->> 'name');
  end if;
  v_nickname := left(v_nickname, 30);

  -- avatar_url：metadata 的 avatar_url（或 picture）；過長則忽略
  v_avatar := coalesce(nullif(new.raw_user_meta_data ->> 'avatar_url', ''), nullif(new.raw_user_meta_data ->> 'picture', ''));
  if char_length(v_avatar) > 500 then
    v_avatar := null;
  end if;

  -- seed 帳號：只有 dev flag 開啟且帶 seed_profile_id 時，才指定固定 profile id
  select f.enabled into v_dev from app.dev_flags f where f.key = 'allow_password_login';
  if coalesce(v_dev, false) and jsonb_typeof(new.raw_app_meta_data -> 'seed_profile_id') = 'number' then
    v_seed_id := (new.raw_app_meta_data ->> 'seed_profile_id')::bigint;
  end if;

  loop
    begin
      if v_seed_id is not null then
        insert into public.profiles (id, auth_user_id, username, nickname, avatar_url)
        overriding system value
        values (v_seed_id, new.id, v_username, case when v_nickname = '' then v_username else v_nickname end, v_avatar);
      else
        insert into public.profiles (auth_user_id, username, nickname, avatar_url)
        values (new.id, v_username, case when v_nickname = '' then v_username else v_nickname end, v_avatar);
      end if;
      exit;
    exception when unique_violation then
      v_try := v_try + 1;
      if v_given is not null or v_try >= 20 then
        raise;
      end if;
      v_username := 'u_' || lpad(to_hex(floor(random() * 4294967296)::bigint), 8, '0');
    end;
  end loop;
  return new;
end $$;

create trigger guard_auth_user before insert on auth.users
  for each row execute function app.guard_auth_user();
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- ------------------------------------------------------------
-- public.api_fetch_me
-- ------------------------------------------------------------
create or replace function public.api_fetch_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  return app.me_json(v_me);
end $$;
revoke all on function public.api_fetch_me() from public, anon;
grant execute on function public.api_fetch_me() to authenticated;

-- ------------------------------------------------------------
-- app schema 權限：內部函式全部不可由 client 執行，只開放 policy 需要的兩支
-- ------------------------------------------------------------
revoke all on all functions in schema app from public, anon, authenticated;
grant usage on schema app to authenticated;
grant execute on function app.current_profile_id() to authenticated;
grant execute on function app.is_allowed_auth_user() to authenticated;
