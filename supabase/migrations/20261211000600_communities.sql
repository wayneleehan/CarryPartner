-- T7 communities：社群核心 19 支 RPC＋serializer（對照 mock/handlers/communities.ts、spec §7.9）。
--
-- 約定同 20261211000110_core_helpers.sql：
--   * 每支 public.api_* 都是 SECURITY DEFINER、set search_path = ''，第一行 `v_me bigint := app.require_me()`。
--   * 錯誤一律 perform app.fail(status, code, detail)；detail 與 mock 相同。
--   * 容量競態：join／approve／accept（以及 invite、update）在計算成員數之前，先對 communities 那一列 `for update`，
--     所以同一社群的這些操作會被序列化，人數不會超過 max_members。
--   * 檢查順序逐行對照 mock：欄位格式（FastAPI 驗證層）→ 社群 404 → 權限 → 業務規則。
--
-- 給其他任務用的 serializer：app.community_summary(p_viewer, p_cid)（T11 discover 使用）。
-- 刻意不做的事：不過濾封鎖關係（mock 的社群列表／成員不看 blocks）。

-- ------------------------------------------------------------
-- 內部 helper（revoke 在檔尾）
-- ------------------------------------------------------------

-- CommunitySummary；社群不存在 → null。
create or replace function app.community_summary(p_viewer bigint, p_cid bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'avatar_url', c.avatar_url,
    'category', c.category,
    'excerpt', left(regexp_replace(c.description, '[\r\n]+', '', 'g'), 80),
    'visibility', c.visibility,
    'member_count', (select count(*) from public.community_members m where m.community_id = c.id),
    'max_members', c.max_members,
    'tags', app.tag_refs(array(select ct.tag_id from public.community_tags ct where ct.community_id = c.id)),
    -- 頭像堆疊：owner 優先，其餘依加入時間、id；最多 5 位
    'member_preview', coalesce((
      select jsonb_agg(app.user_summary(x.user_id) order by x.ord)
      from (
        select m.user_id,
               row_number() over (order by (m.role <> 'owner'), m.joined_at, m.id) as ord
        from public.community_members m
        where m.community_id = c.id
        order by ord
        limit 5
      ) x
    ), '[]'::jsonb),
    'my_role', app.member_role(c.id, p_viewer),
    'my_request_status', (
      select 'pending'::text
      from public.community_join_requests r
      where r.community_id = c.id and r.user_id = p_viewer and r.direction = 'request' and r.status = 'pending'
      limit 1),
    'created_at', c.created_at)
  from public.communities c
  where c.id = p_cid
$$;

-- CommunityDetail；invite_code 只給 owner／admin。
create or replace function app.community_detail(p_viewer bigint, p_cid bigint) returns jsonb
language sql stable set search_path = '' as $$
  select app.community_summary(p_viewer, c.id) || jsonb_build_object(
    'description', c.description,
    'goal_text', c.goal_text,
    'creator', app.user_summary(c.creator_id),
    'invite_code', case when app.is_community_admin(c.id, p_viewer) then c.invite_code end,
    'has_pending_invite', exists (
      select 1 from public.community_join_requests r
      where r.community_id = c.id and r.user_id = p_viewer and r.direction = 'invite' and r.status = 'pending'))
  from public.communities c
  where c.id = p_cid
$$;

-- Member
create or replace function app.member_json(p_mid bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('user', app.user_summary(m.user_id), 'role', m.role, 'joined_at', m.joined_at)
  from public.community_members m
  where m.id = p_mid
$$;

-- JoinRequest
create or replace function app.join_request_json(p_rid bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id,
    'community', jsonb_build_object('id', c.id, 'name', c.name),
    'user', app.user_summary(r.user_id),
    'direction', r.direction,
    'message', r.message,
    'status', r.status,
    'created_at', r.created_at)
  from public.community_join_requests r
  join public.communities c on c.id = r.community_id
  where r.id = p_rid
$$;

-- 10 字元 URL-safe 邀請碼（64 位元隨機；用核心的 gen_random_uuid，不依賴 pgcrypto 的 schema 位置），且不與既有社群重複。
create or replace function app.new_invite_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_code text;
begin
  loop
    v_code := substr(translate(encode(decode(
      substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4),
      'hex'), 'base64'), '+/=', '-_'), 1, 10);
    exit when not exists (select 1 from public.communities c where c.invite_code = v_code);
  end loop;
  return v_code;
end $$;

-- 建立／更新共用的欄位格式檢查（對照 mock checkCreateRequired＋checkFields），失敗 → 422 validation_error。
create or replace function app.community_fields_check(p_body jsonb, p_create boolean) returns void
language plpgsql set search_path = '' as $$
declare
  v_max numeric;
begin
  if p_body is null or jsonb_typeof(p_body) <> 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if p_create and (
       jsonb_typeof(p_body -> 'name') is distinct from 'string'
    or jsonb_typeof(p_body -> 'category') is distinct from 'string'
    or jsonb_typeof(p_body -> 'description') is distinct from 'string'
    or jsonb_typeof(p_body -> 'max_members') is distinct from 'number'
    or jsonb_typeof(p_body -> 'visibility') is distinct from 'string'
    or jsonb_typeof(p_body -> 'tags') is distinct from 'array') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if p_body ? 'name' then
    if jsonb_typeof(p_body -> 'name') is distinct from 'string'
       or char_length(app.strip_text(p_body ->> 'name')) not between 1 and 50 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;
  if p_body ? 'category' then
    if jsonb_typeof(p_body -> 'category') is distinct from 'string'
       or not (p_body ->> 'category' = any (array['course', 'skill', 'interest', 'project', 'language', 'sport'])) then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;
  if p_body ? 'description' then
    if jsonb_typeof(p_body -> 'description') is distinct from 'string' or char_length(p_body ->> 'description') > 2000 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;
  if p_body ? 'goal_text' and jsonb_typeof(p_body -> 'goal_text') <> 'null' then
    if jsonb_typeof(p_body -> 'goal_text') is distinct from 'string' or char_length(p_body ->> 'goal_text') > 500 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;
  if p_body ? 'avatar_url' and jsonb_typeof(p_body -> 'avatar_url') <> 'null' then
    if jsonb_typeof(p_body -> 'avatar_url') is distinct from 'string' or char_length(p_body ->> 'avatar_url') > 500 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    perform app.check_image_url(p_body ->> 'avatar_url');
  end if;
  if p_body ? 'max_members' then
    if jsonb_typeof(p_body -> 'max_members') is distinct from 'number' then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_max := (p_body ->> 'max_members')::numeric;
    if v_max <> trunc(v_max) or v_max < 2 or v_max > 500 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;
  if p_body ? 'visibility' then
    if jsonb_typeof(p_body -> 'visibility') is distinct from 'string'
       or not (p_body ->> 'visibility' = any (array['public', 'private'])) then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;
  if p_body ? 'tags' and jsonb_typeof(p_body -> 'tags') is distinct from 'array' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
end $$;

-- ------------------------------------------------------------
-- 列表與推薦
-- ------------------------------------------------------------

-- 預設依成員數遞減、同數依 id 遞減；mine=true 依我的加入時間新→舊；sort=newest 依 created_at 新→舊。
create or replace function public.api_list_communities(p_query jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_page int;
  v_size int;
  v_q text := lower(app.strip_text(p_query ->> 'q'));
  v_tag text := lower(app.strip_text(p_query ->> 'tag'));
  v_cat text := nullif(p_query ->> 'category', '');
  v_vis text := nullif(p_query ->> 'visibility', '');
  v_sort text := p_query ->> 'sort';
  v_mine boolean := coalesce((nullif(p_query ->> 'mine', ''))::boolean, false);
  v_member bigint := nullif(p_query ->> 'member_id', '')::bigint;
  v_ids bigint[];
  v_items jsonb;
begin
  select a.page, a.page_size into v_page, v_size from app.page_args(coalesce(p_query, '{}'::jsonb)) a;

  with f as (
    select c.id, c.created_at, mm.joined_at as my_joined, mm.id as my_mid,
           (select count(*) from public.community_members m where m.community_id = c.id) as members
    from public.communities c
    left join public.community_members mm on mm.community_id = c.id and mm.user_id = v_me
    where (v_q = ''
           or position(v_q in lower(c.name)) > 0
           or position(v_q in lower(c.description)) > 0
           or exists (select 1 from public.community_tags ct join public.tags t on t.id = ct.tag_id
                      where ct.community_id = c.id and position(v_q in t.name_key) > 0))
      and (v_cat is null or c.category = v_cat)
      and (v_tag = ''
           or exists (select 1 from public.community_tags ct join public.tags t on t.id = ct.tag_id
                      where ct.community_id = c.id and t.name_key = v_tag))
      and (v_vis is null or c.visibility = v_vis)
      and (not v_mine or mm.id is not null)
      -- 看別人時只回公開社群＋我也在的私密社群
      and (v_member is null
           or (exists (select 1 from public.community_members x where x.community_id = c.id and x.user_id = v_member)
               and (c.visibility <> 'private' or mm.id is not null)))
  )
  select coalesce(array_agg(f.id order by
           (case when v_mine then f.my_joined end) desc nulls last,
           (case when v_mine then f.my_mid end) desc nulls last,
           (case when not v_mine and v_sort = 'newest' then f.created_at end) desc nulls last,
           (case when not v_mine and v_sort is distinct from 'newest' then f.members end) desc nulls last,
           f.id desc), '{}'::bigint[])
    into v_ids
  from f;

  select coalesce(jsonb_agg(app.community_summary(v_me, x.id) order by x.o), '[]'::jsonb)
    into v_items
  from unnest(v_ids[(v_page - 1) * v_size + 1 : v_page * v_size]) with ordinality x(id, o);

  return app.page_json(v_items, cardinality(v_ids), v_page, v_size);
end $$;

-- 推薦：社群標籤與我的標籤（have＋want）交集數 ×2，加上社群 category 對應到我 have 的標籤類別 +1；
-- 排除已加入；分數 >0 者依分數、成員數、id 遞減；不足 limit 時用成員數最多的公開社群補滿。
create or replace function public.api_get_recommended_communities(p_limit int default 6) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_n int := least(50, greatest(1, coalesce(p_limit, 6)));
begin
  return coalesce((
    select jsonb_agg(app.community_summary(v_me, r.id) order by r.rn)
    from (
      select s.id,
             row_number() over (
               order by (s.score > 0) desc, (case when s.score > 0 then s.score else 0 end) desc, s.members desc, s.id desc
             ) as rn
      from (
        select c.id, c.visibility,
               (select count(*) from public.community_tags ct
                 where ct.community_id = c.id
                   and ct.tag_id in (select ut.tag_id from public.user_tags ut where ut.user_id = v_me)) * 2
               + case when exists (
                   select 1 from public.user_tags ut join public.tags t on t.id = ut.tag_id
                   where ut.user_id = v_me and ut.kind = 'have' and t.category = c.category) then 1 else 0 end as score,
               (select count(*) from public.community_members m where m.community_id = c.id) as members
        from public.communities c
        where not exists (select 1 from public.community_members m where m.community_id = c.id and m.user_id = v_me)
      ) s
      where s.score > 0 or s.visibility = 'public'
      order by rn
      limit v_n
    ) r
  ), '[]'::jsonb);
end $$;

-- ------------------------------------------------------------
-- 建立、讀取、更新、刪除
-- ------------------------------------------------------------

create or replace function public.api_create_community(p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_tags bigint[];
  v_id bigint;
begin
  perform app.community_fields_check(p_body, true);
  v_tags := app.resolve_tag_inputs(p_body -> 'tags', array['course', 'skill', 'sport', 'language', 'interest'], v_me);
  perform app.rate_limit(v_me, 'create_community', 10, interval '1 day');

  insert into public.communities (name, avatar_url, category, description, goal_text, max_members, visibility, invite_code, creator_id)
  values (
    app.strip_text(p_body ->> 'name'),
    p_body ->> 'avatar_url',
    p_body ->> 'category',
    p_body ->> 'description',
    coalesce(p_body ->> 'goal_text', ''),
    (p_body ->> 'max_members')::numeric::int,
    p_body ->> 'visibility',
    app.new_invite_code(),
    v_me)
  returning id into v_id;

  insert into public.community_tags (community_id, tag_id)
  select v_id, t.tag_id from unnest(v_tags) as t(tag_id);
  insert into public.community_members (community_id, user_id, role) values (v_id, v_me, 'owner');

  return app.community_detail(v_me, v_id);
end $$;

create or replace function public.api_get_community(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
begin
  if not exists (select 1 from public.communities c where c.id = p_id) then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  return app.community_detail(v_me, p_id);
end $$;

create or replace function public.api_update_community(p_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_c public.communities;
  v_tags bigint[];
  v_n int;
begin
  perform app.community_fields_check(p_body, false);
  select * into v_c from public.communities c where c.id = p_id for update;
  if not found then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  if not app.is_community_admin(p_id, v_me) then
    perform app.fail(403, 'not_admin', '僅限社群管理員');
  end if;
  if p_body ? 'max_members' then
    select count(*) into v_n from public.community_members m where m.community_id = p_id;
    if (p_body ->> 'max_members')::numeric < v_n then
      perform app.fail(409, 'max_below_members', '人數上限不可低於目前成員數');
    end if;
  end if;
  if p_body ? 'tags' then
    v_tags := app.resolve_tag_inputs(p_body -> 'tags', array['course', 'skill', 'sport', 'language', 'interest'], v_me);
  end if;

  update public.communities c set
    name = case when p_body ? 'name' then app.strip_text(p_body ->> 'name') else c.name end,
    avatar_url = case when p_body ? 'avatar_url' then p_body ->> 'avatar_url' else c.avatar_url end,
    category = case when p_body ? 'category' then p_body ->> 'category' else c.category end,
    description = case when p_body ? 'description' then p_body ->> 'description' else c.description end,
    goal_text = case when p_body ? 'goal_text' then coalesce(p_body ->> 'goal_text', '') else c.goal_text end,
    max_members = case when p_body ? 'max_members' then (p_body ->> 'max_members')::numeric::int else c.max_members end,
    visibility = case when p_body ? 'visibility' then p_body ->> 'visibility' else c.visibility end
  where c.id = p_id;

  if p_body ? 'tags' then
    delete from public.community_tags ct where ct.community_id = p_id;
    insert into public.community_tags (community_id, tag_id)
    select p_id, t.tag_id from unnest(v_tags) as t(tag_id);
  end if;
  return app.community_detail(v_me, p_id);
end $$;

-- 成員、申請／邀請、公告、訊息、目標、活動（含 RSVP、標籤）都由 FK on delete cascade 一併刪除；
-- exchange_records.event_id 由 FK on delete set null 置空。
create or replace function public.api_delete_community(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
begin
  if not exists (select 1 from public.communities c where c.id = p_id) then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  if app.member_role(p_id, v_me) is distinct from 'owner' then
    perform app.fail(403, 'not_owner', '僅限社群建立者');
  end if;
  delete from public.communities c where c.id = p_id;
end $$;

-- ------------------------------------------------------------
-- 加入與退出
-- ------------------------------------------------------------

-- 加入規則（spec §7.9，依序）：
--   1. 已是成員 → already_member；人數已達上限 → community_full
--   2. 我有 pending invite → 直接加入，invite 設 approved
--   3. 公開社群 → 直接加入；4. 私密社群且 invite_code 相符 → 直接加入
--   5. 私密社群其他情況 → 已有 pending request 則 request_pending，否則建立申請
create or replace function public.api_join_community(p_id bigint, p_body jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_body jsonb := coalesce(p_body, '{}'::jsonb);
  v_c public.communities;
  v_n int;
  v_inv_id bigint;
begin
  if jsonb_typeof(v_body) <> 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if v_body ? 'message' and jsonb_typeof(v_body -> 'message') <> 'null' then
    if jsonb_typeof(v_body -> 'message') is distinct from 'string' or char_length(v_body ->> 'message') > 300 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;

  select * into v_c from public.communities c where c.id = p_id for update;
  if not found then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;

  if app.is_member(p_id, v_me) then
    perform app.fail(409, 'already_member', '你已經是社群成員');
  end if;
  select count(*) into v_n from public.community_members m where m.community_id = p_id;
  if v_n >= v_c.max_members then
    perform app.fail(409, 'community_full', '社群人數已滿');
  end if;
  perform app.rate_limit(v_me, 'join_community', 30, interval '1 hour');

  select r.id into v_inv_id
  from public.community_join_requests r
  where r.community_id = p_id and r.user_id = v_me and r.direction = 'invite' and r.status = 'pending';
  if v_inv_id is not null then
    update public.community_join_requests r
       set status = 'approved', resolved_at = app.now_tpe(), resolved_by = v_me
     where r.id = v_inv_id;
    insert into public.community_members (community_id, user_id, role) values (p_id, v_me, 'member');
    return jsonb_build_object('status', 'joined', 'community', app.community_detail(v_me, p_id));
  end if;

  if v_c.visibility = 'public'
     or (jsonb_typeof(v_body -> 'invite_code') = 'string' and v_body ->> 'invite_code' = v_c.invite_code) then
    -- 我若還有自己送出的 pending 申請，一併標為 approved，避免 pending 計數殘留
    update public.community_join_requests r
       set status = 'approved', resolved_at = app.now_tpe(), resolved_by = v_me
     where r.community_id = p_id and r.user_id = v_me and r.direction = 'request' and r.status = 'pending';
    insert into public.community_members (community_id, user_id, role) values (p_id, v_me, 'member');
    return jsonb_build_object('status', 'joined', 'community', app.community_detail(v_me, p_id));
  end if;

  if exists (
    select 1 from public.community_join_requests r
    where r.community_id = p_id and r.user_id = v_me and r.direction = 'request' and r.status = 'pending') then
    perform app.fail(409, 'request_pending', '你已送出入會申請，請等待審核');
  end if;
  insert into public.community_join_requests (community_id, user_id, direction, invited_by, message, status)
  values (p_id, v_me, 'request', null, coalesce(v_body ->> 'message', ''), 'pending');
  return jsonb_build_object('status', 'pending', 'community', app.community_detail(v_me, p_id));
end $$;

create or replace function public.api_leave_community(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_role text;
begin
  if not exists (select 1 from public.communities c where c.id = p_id) then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  v_role := app.member_role(p_id, v_me);
  if v_role is null then
    perform app.fail(403, 'not_member', '僅限社群成員');
  end if;
  if v_role = 'owner' then
    perform app.fail(400, 'owner_cannot_leave', '社群建立者不能退出社群');
  end if;
  delete from public.community_members m where m.community_id = p_id and m.user_id = v_me;
end $$;

-- ------------------------------------------------------------
-- 成員與角色
-- ------------------------------------------------------------

create or replace function public.api_list_members(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_vis text;
begin
  select c.visibility into v_vis from public.communities c where c.id = p_id;
  if v_vis is null then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  if v_vis = 'private' and not app.is_member(p_id, v_me) then
    perform app.fail(403, 'not_member', '僅限社群成員');
  end if;
  return coalesce((
    select jsonb_agg(app.member_json(m.id)
             order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, m.joined_at, m.id)
    from public.community_members m
    where m.community_id = p_id
  ), '[]'::jsonb);
end $$;

create or replace function public.api_update_member_role(p_id bigint, p_user_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_target public.community_members;
begin
  if p_body is null or jsonb_typeof(p_body) <> 'object'
     or jsonb_typeof(p_body -> 'role') is distinct from 'string'
     or not (p_body ->> 'role' = any (array['admin', 'member'])) then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if not exists (select 1 from public.communities c where c.id = p_id) then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  if app.member_role(p_id, v_me) is distinct from 'owner' then
    perform app.fail(403, 'not_owner', '僅限社群建立者');
  end if;
  select * into v_target from public.community_members m where m.community_id = p_id and m.user_id = p_user_id;
  if found and v_target.role = 'owner' then
    perform app.fail(400, 'cannot_change_owner', '不能變更建立者的角色');
  end if;
  if not found then
    perform app.fail(404, 'member_not_found', '找不到此成員');
  end if;
  update public.community_members m set role = p_body ->> 'role' where m.id = v_target.id;
  return app.member_json(v_target.id);
end $$;

-- owner 永遠不可被移除（先於 admin 權限判斷）；admin 只能移除一般成員；owner 可移除任何非 owner。
create or replace function public.api_remove_member(p_id bigint, p_user_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_actor text;
  v_target public.community_members;
begin
  if not exists (select 1 from public.communities c where c.id = p_id) then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  v_actor := app.member_role(p_id, v_me);
  if v_actor is null or v_actor not in ('owner', 'admin') then
    perform app.fail(403, 'not_admin', '僅限社群管理員');
  end if;
  select * into v_target from public.community_members m where m.community_id = p_id and m.user_id = p_user_id;
  if not found then
    perform app.fail(404, 'member_not_found', '找不到此成員');
  end if;
  if v_target.role = 'owner' then
    perform app.fail(400, 'cannot_remove_owner', '不能移除社群建立者');
  end if;
  if v_actor = 'admin' and v_target.role <> 'member' then
    perform app.fail(403, 'cannot_remove_admin', '管理員只能移除一般成員');
  end if;
  delete from public.community_members m where m.id = v_target.id;
end $$;

-- ------------------------------------------------------------
-- 入會申請與邀請
-- ------------------------------------------------------------

create or replace function public.api_list_join_requests(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
begin
  if not exists (select 1 from public.communities c where c.id = p_id) then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  if not app.is_community_admin(p_id, v_me) then
    perform app.fail(403, 'not_admin', '僅限社群管理員');
  end if;
  return coalesce((
    select jsonb_agg(app.join_request_json(r.id) order by r.created_at desc, r.id desc)
    from public.community_join_requests r
    where r.community_id = p_id and r.status = 'pending'
  ), '[]'::jsonb);
end $$;

create or replace function public.api_approve_join_request(p_id bigint, p_request_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_c public.communities;
  v_r public.community_join_requests;
  v_n int;
begin
  select * into v_c from public.communities c where c.id = p_id for update;
  if not found then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  if not app.is_community_admin(p_id, v_me) then
    perform app.fail(403, 'not_admin', '僅限社群管理員');
  end if;
  select * into v_r from public.community_join_requests r where r.id = p_request_id and r.community_id = p_id;
  if not found then
    perform app.fail(404, 'request_not_found', '找不到此申請');
  end if;
  if v_r.direction <> 'request' then
    perform app.fail(400, 'not_a_request', '這不是入會申請');
  end if;
  if v_r.status <> 'pending' then
    perform app.fail(409, 'request_not_pending', '此申請已處理');
  end if;
  if not app.is_member(p_id, v_r.user_id) then
    select count(*) into v_n from public.community_members m where m.community_id = p_id;
    if v_n >= v_c.max_members then
      perform app.fail(409, 'community_full', '社群人數已滿');
    end if;
    insert into public.community_members (community_id, user_id, role) values (p_id, v_r.user_id, 'member');
  end if;
  update public.community_join_requests r
     set status = 'approved', resolved_at = app.now_tpe(), resolved_by = v_me
   where r.id = p_request_id;
  return app.join_request_json(p_request_id);
end $$;

create or replace function public.api_reject_join_request(p_id bigint, p_request_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_r public.community_join_requests;
begin
  if not exists (select 1 from public.communities c where c.id = p_id) then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  if not app.is_community_admin(p_id, v_me) then
    perform app.fail(403, 'not_admin', '僅限社群管理員');
  end if;
  select * into v_r from public.community_join_requests r where r.id = p_request_id and r.community_id = p_id for update;
  if not found then
    perform app.fail(404, 'request_not_found', '找不到此申請');
  end if;
  if v_r.direction <> 'request' then
    perform app.fail(400, 'not_a_request', '這不是入會申請');
  end if;
  if v_r.status <> 'pending' then
    perform app.fail(409, 'request_not_pending', '此申請已處理');
  end if;
  update public.community_join_requests r
     set status = 'rejected', resolved_at = app.now_tpe(), resolved_by = v_me
   where r.id = p_request_id;
  return app.join_request_json(p_request_id);
end $$;

create or replace function public.api_invite_member(p_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_c public.communities;
  v_uid bigint;
  v_rid bigint;
begin
  if p_body is null or jsonb_typeof(p_body) <> 'object'
     or jsonb_typeof(p_body -> 'user_id') is distinct from 'number'
     or (p_body ->> 'user_id')::numeric <> trunc((p_body ->> 'user_id')::numeric)
     or (p_body ->> 'user_id')::numeric not between 1 and 9007199254740991 then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  -- 鎖住社群：與 join／approve 序列化，避免「已是成員」與「pending」的判斷被同時插入搶先
  select * into v_c from public.communities c where c.id = p_id for update;
  if not found then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  if not app.is_community_admin(p_id, v_me) then
    perform app.fail(403, 'not_admin', '僅限社群管理員');
  end if;
  select p.id into v_uid from public.profiles p where p.id = (p_body ->> 'user_id')::bigint and p.is_active;
  if v_uid is null then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;
  if app.is_blocked_either(v_me, v_uid) then
    perform app.fail(403, 'blocked', '無法與此使用者互動');
  end if;
  if app.is_member(p_id, v_uid) then
    perform app.fail(409, 'already_member', '此人已是社群成員');
  end if;
  if exists (
    select 1 from public.community_join_requests r
    where r.community_id = p_id and r.user_id = v_uid and r.status = 'pending') then
    perform app.fail(409, 'request_pending', '此人已有待處理的申請或邀請');
  end if;
  perform app.rate_limit(v_me, 'invite_member', 60, interval '1 hour');
  insert into public.community_join_requests (community_id, user_id, direction, invited_by, message, status)
  values (p_id, v_uid, 'invite', v_me, '', 'pending')
  returning id into v_rid;
  return app.join_request_json(v_rid);
end $$;

create or replace function public.api_regenerate_invite_code(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_code text;
begin
  if not exists (select 1 from public.communities c where c.id = p_id) then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
  if not app.is_community_admin(p_id, v_me) then
    perform app.fail(403, 'not_admin', '僅限社群管理員');
  end if;
  v_code := app.new_invite_code();
  update public.communities c set invite_code = v_code where c.id = p_id;
  return jsonb_build_object('invite_code', v_code);
end $$;

create or replace function public.api_list_my_community_invites() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
begin
  return coalesce((
    select jsonb_agg(app.join_request_json(r.id) order by r.created_at desc, r.id desc)
    from public.community_join_requests r
    where r.user_id = v_me and r.direction = 'invite' and r.status = 'pending'
  ), '[]'::jsonb);
end $$;

-- 只能處理給我的 pending 邀請。先鎖社群再重讀邀請，避免同一封邀請被並行處理兩次。
create or replace function public.api_accept_community_invite(p_request_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_cid bigint;
  v_c public.communities;
  v_r public.community_join_requests;
  v_n int;
begin
  select r.community_id into v_cid
  from public.community_join_requests r
  where r.id = p_request_id and r.user_id = v_me and r.direction = 'invite';
  if v_cid is null then
    perform app.fail(404, 'request_not_found', '找不到此邀請');
  end if;
  select * into v_c from public.communities c where c.id = v_cid for update;
  select * into v_r from public.community_join_requests r where r.id = p_request_id;
  if v_c.id is null or v_r.id is null then
    perform app.fail(404, 'request_not_found', '找不到此邀請');
  end if;
  if v_r.status <> 'pending' then
    perform app.fail(409, 'request_not_pending', '此邀請已處理');
  end if;
  if not app.is_member(v_cid, v_me) then
    select count(*) into v_n from public.community_members m where m.community_id = v_cid;
    if v_n >= v_c.max_members then
      perform app.fail(409, 'community_full', '社群人數已滿');
    end if;
    insert into public.community_members (community_id, user_id, role) values (v_cid, v_me, 'member');
  end if;
  update public.community_join_requests r
     set status = 'approved', resolved_at = app.now_tpe(), resolved_by = v_me
   where r.id = p_request_id;
  return app.join_request_json(p_request_id);
end $$;

create or replace function public.api_decline_community_invite(p_request_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_r public.community_join_requests;
begin
  select * into v_r from public.community_join_requests r
  where r.id = p_request_id and r.user_id = v_me and r.direction = 'invite'
  for update;
  if not found then
    perform app.fail(404, 'request_not_found', '找不到此邀請');
  end if;
  if v_r.status <> 'pending' then
    perform app.fail(409, 'request_not_pending', '此邀請已處理');
  end if;
  update public.community_join_requests r
     set status = 'rejected', resolved_at = app.now_tpe(), resolved_by = v_me
   where r.id = p_request_id;
  return app.join_request_json(p_request_id);
end $$;

-- ------------------------------------------------------------
-- 權限：app 內部函式不給 client；public.api_* 只給 authenticated
-- ------------------------------------------------------------
revoke all on function app.community_summary(bigint, bigint) from public, anon, authenticated;
revoke all on function app.community_detail(bigint, bigint) from public, anon, authenticated;
revoke all on function app.member_json(bigint) from public, anon, authenticated;
revoke all on function app.join_request_json(bigint) from public, anon, authenticated;
revoke all on function app.new_invite_code() from public, anon, authenticated;
revoke all on function app.community_fields_check(jsonb, boolean) from public, anon, authenticated;

revoke all on function public.api_list_communities(jsonb) from public, anon;
revoke all on function public.api_get_recommended_communities(int) from public, anon;
revoke all on function public.api_create_community(jsonb) from public, anon;
revoke all on function public.api_get_community(bigint) from public, anon;
revoke all on function public.api_update_community(bigint, jsonb) from public, anon;
revoke all on function public.api_delete_community(bigint) from public, anon;
revoke all on function public.api_join_community(bigint, jsonb) from public, anon;
revoke all on function public.api_leave_community(bigint) from public, anon;
revoke all on function public.api_list_members(bigint) from public, anon;
revoke all on function public.api_update_member_role(bigint, bigint, jsonb) from public, anon;
revoke all on function public.api_remove_member(bigint, bigint) from public, anon;
revoke all on function public.api_list_join_requests(bigint) from public, anon;
revoke all on function public.api_approve_join_request(bigint, bigint) from public, anon;
revoke all on function public.api_reject_join_request(bigint, bigint) from public, anon;
revoke all on function public.api_invite_member(bigint, jsonb) from public, anon;
revoke all on function public.api_regenerate_invite_code(bigint) from public, anon;
revoke all on function public.api_list_my_community_invites() from public, anon;
revoke all on function public.api_accept_community_invite(bigint) from public, anon;
revoke all on function public.api_decline_community_invite(bigint) from public, anon;

grant execute on function public.api_list_communities(jsonb) to authenticated;
grant execute on function public.api_get_recommended_communities(int) to authenticated;
grant execute on function public.api_create_community(jsonb) to authenticated;
grant execute on function public.api_get_community(bigint) to authenticated;
grant execute on function public.api_update_community(bigint, jsonb) to authenticated;
grant execute on function public.api_delete_community(bigint) to authenticated;
grant execute on function public.api_join_community(bigint, jsonb) to authenticated;
grant execute on function public.api_leave_community(bigint) to authenticated;
grant execute on function public.api_list_members(bigint) to authenticated;
grant execute on function public.api_update_member_role(bigint, bigint, jsonb) to authenticated;
grant execute on function public.api_remove_member(bigint, bigint) to authenticated;
grant execute on function public.api_list_join_requests(bigint) to authenticated;
grant execute on function public.api_approve_join_request(bigint, bigint) to authenticated;
grant execute on function public.api_reject_join_request(bigint, bigint) to authenticated;
grant execute on function public.api_invite_member(bigint, jsonb) to authenticated;
grant execute on function public.api_regenerate_invite_code(bigint) to authenticated;
grant execute on function public.api_list_my_community_invites() to authenticated;
grant execute on function public.api_accept_community_invite(bigint) to authenticated;
grant execute on function public.api_decline_community_invite(bigint) to authenticated;
