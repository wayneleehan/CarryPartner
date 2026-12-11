-- T8 communityContent：社群公告、社群聊天（含 community.message 推播）、目標（14 支 RPC）。
-- 行為對照 frontend/src/api/mock/handlers/communityContent.ts；權限 V／M／A 見 spec §7.10：
--   V＝公開社群任何登入者或成員（讀公告）；M＝成員（聊天、目標、完成）；A＝owner／admin（所有管理寫入）。
-- 每支函式的檢查順序固定：require_me → 社群 404 → 權限 → 資源 404 → 欄位驗證（同 mock）。
-- 偏離 mock 的地方（刻意）：
--   * api_add_goal_item 也受「項目上限 30」限制（mock 只在建立目標時檢查）。
--   * 公告內文上限 5000 字、目標描述上限 2000 字（mock 與 spec 都沒有上限；避免無限制寫入）。
--   * 聊天訊息 rate limit 30/分（plan §3.4）；mock 的 communityScript 自動回覆不移植。

-- ------------------------------------------------------------
-- 內部 helper（前綴 cc_；全部不對 client 開放）
-- ------------------------------------------------------------
create or replace function app.cc_community_or_404(p_cid bigint) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.communities c where c.id = p_cid) then
    perform app.fail(404, 'community_not_found', '找不到社群');
  end if;
end $$;

create or replace function app.cc_require_member(p_cid bigint, p_uid bigint) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not app.is_member(p_cid, p_uid) then
    perform app.fail(403, 'not_member', '僅限社群成員');
  end if;
end $$;

create or replace function app.cc_require_admin(p_cid bigint, p_uid bigint) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not app.is_community_admin(p_cid, p_uid) then
    perform app.fail(403, 'not_admin', '僅限社群管理員');
  end if;
end $$;

create or replace function app.cc_require_viewer(p_cid bigint, p_uid bigint) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not app.can_view_community_content(p_cid, p_uid) then
    perform app.fail(403, 'not_member', '僅限社群成員');
  end if;
end $$;

-- body 裡的布林欄位：缺少或 null → null；不是布林 → 422。
create or replace function app.cc_opt_bool(p jsonb, p_key text) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if p -> p_key is null or jsonb_typeof(p -> p_key) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p -> p_key) <> 'boolean' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  return (p ->> p_key)::boolean;
end $$;

-- body 裡的日期欄位（YYYY-MM-DD）：缺少或 null → null；格式或日期不合法 → 422。
create or replace function app.cc_opt_date(p jsonb, p_key text) returns date
language plpgsql immutable set search_path = '' as $$
begin
  if p -> p_key is null or jsonb_typeof(p -> p_key) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p -> p_key) <> 'string' or (p ->> p_key) !~ '^\d{4}-\d{2}-\d{2}$' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  begin
    return (p ->> p_key)::date;
  exception when others then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end;
  return null;
end $$;

-- 目標項目標題陣列：缺少或 null → 空；不是陣列、超過 30 個、任一項非字串／空白／超過 100 字 → 422。
create or replace function app.cc_item_titles(p_items jsonb) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  v_titles text[] := '{}';
  v_el jsonb;
begin
  if p_items is null or jsonb_typeof(p_items) = 'null' then
    return v_titles;
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 30 then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  for v_el in select e from jsonb_array_elements(p_items) e loop
    v_titles := v_titles || app.req_text(jsonb_build_object('t', v_el), 't', 100);
  end loop;
  return v_titles;
end $$;

-- ------------------------------------------------------------
-- serializer（欄位與 types.ts 相同）
-- ------------------------------------------------------------
create or replace function app.announcement_json(p_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id,
    'community_id', a.community_id,
    'author', app.user_summary(a.author_id),
    'title', a.title,
    'body', a.body,
    'is_pinned', a.is_pinned,
    'created_at', a.created_at,
    'updated_at', a.updated_at)
  from public.community_announcements a
  where a.id = p_id
$$;

create or replace function app.community_message_json(p_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id,
    'community_id', m.community_id,
    'sender', app.user_summary(m.sender_id),
    'body', m.body,
    'created_at', m.created_at)
  from public.community_messages m
  where m.id = p_id
$$;

-- Goal：progress＝Σ完成人數 ÷ (項目數 × 成員數)，四捨五入到 3 位；完成人數只算目前仍是成員者。
-- my_progress＝我完成的項目數 ÷ 項目數（不四捨五入）。項目數或成員數為 0 時都是 0。
create or replace function app.goal_json(p_viewer bigint, p_gid bigint) returns jsonb
language sql stable set search_path = '' as $$
  with g as (
    select * from public.community_goals where id = p_gid
  ),
  mc as (
    select count(*)::int as n from public.community_members m join g on m.community_id = g.community_id
  ),
  it as (
    select i.id, i.title, i.position as pos,
      (select count(*)::int from public.goal_item_completions c
         join public.community_members m on m.user_id = c.user_id and m.community_id = g.community_id
        where c.item_id = i.id) as cnt,
      exists (select 1 from public.goal_item_completions c where c.item_id = i.id and c.user_id = p_viewer) as mine
    from public.goal_items i, g
    where i.goal_id = g.id
  )
  select jsonb_build_object(
    'id', g.id,
    'community_id', g.community_id,
    'title', g.title,
    'description', g.description,
    'due_date', g.due_date,
    'created_by', app.user_summary(g.created_by),
    'created_at', g.created_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', it.id, 'title', it.title, 'position', it.pos,
        'completed_count', it.cnt, 'completed_by_me', it.mine) order by it.pos, it.id)
      from it), '[]'::jsonb),
    'member_count', (select n from mc),
    'progress', case
      when (select count(*) from it) = 0 or (select n from mc) = 0 then 0::float8
      else round((select sum(cnt) from it)::numeric / ((select count(*) from it) * (select n from mc)), 3)::float8
    end,
    'my_progress', case
      when (select count(*) from it) = 0 then 0::float8
      else (select count(*) filter (where mine) from it)::float8 / (select count(*) from it)
    end)
  from g
$$;

-- ------------------------------------------------------------
-- 公告
-- ------------------------------------------------------------
create or replace function public.api_list_announcements(p_cid bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_viewer(p_cid, v_me);
  return coalesce((
    select jsonb_agg(app.announcement_json(a.id) order by a.is_pinned desc, a.created_at desc, a.id desc)
    from public.community_announcements a where a.community_id = p_cid), '[]'::jsonb);
end $$;

create or replace function public.api_create_announcement(p_cid bigint, p_body jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_title text;
  v_text text;
  v_pinned boolean;
  v_id bigint;
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_admin(p_cid, v_me);
  v_title := app.req_text(p_body, 'title', 100);
  v_text := app.req_text(p_body, 'body', 5000);
  v_pinned := coalesce(app.cc_opt_bool(p_body, 'is_pinned'), false);
  insert into public.community_announcements (community_id, author_id, title, body, is_pinned)
  values (p_cid, v_me, v_title, v_text, v_pinned)
  returning id into v_id;
  return app.announcement_json(v_id);
end $$;

create or replace function public.api_update_announcement(p_cid bigint, p_aid bigint, p_body jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_row public.community_announcements;
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_admin(p_cid, v_me);
  select a.* into v_row from public.community_announcements a
   where a.id = p_aid and a.community_id = p_cid for update;
  if v_row.id is null then
    perform app.fail(404, 'announcement_not_found', '找不到公告');
  end if;
  if p_body ? 'title' then
    v_row.title := app.req_text(p_body, 'title', 100);
  end if;
  if p_body ? 'body' then
    v_row.body := app.req_text(p_body, 'body', 5000);
  end if;
  v_row.is_pinned := coalesce(app.cc_opt_bool(p_body, 'is_pinned'), v_row.is_pinned);
  update public.community_announcements a
     set title = v_row.title, body = v_row.body, is_pinned = v_row.is_pinned
   where a.id = p_aid;
  return app.announcement_json(p_aid);
end $$;

create or replace function public.api_delete_announcement(p_cid bigint, p_aid bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_admin(p_cid, v_me);
  delete from public.community_announcements a where a.id = p_aid and a.community_id = p_cid;
  if not found then
    perform app.fail(404, 'announcement_not_found', '找不到公告');
  end if;
end $$;

-- ------------------------------------------------------------
-- 社群聊天
-- ------------------------------------------------------------
-- p_query：{before_id?, limit?}；items 依 id 遞增，取 id < before_id 的最後 limit 則（limit 夾 1–100，預設 30）。
create or replace function public.api_list_community_messages(p_cid bigint, p_query jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_limit int := least(greatest(floor(coalesce(nullif(p_query ->> 'limit', ''), '30')::numeric), 1), 100)::int;
  v_before bigint := nullif(p_query ->> 'before_id', '')::bigint;
  v_ids bigint[];
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_member(p_cid, v_me);
  v_ids := array(
    select m.id from public.community_messages m
     where m.community_id = p_cid and (v_before is null or m.id < v_before)
     order by m.id desc
     limit v_limit + 1);
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(app.community_message_json(i) order by i) from unnest(v_ids[1:v_limit]) i), '[]'::jsonb),
    'has_more', cardinality(v_ids) > v_limit);
end $$;

create or replace function public.api_send_community_message(p_cid bigint, p_body jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_text text;
  v_id bigint;
  v_msg jsonb;
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_member(p_cid, v_me);
  v_text := app.req_text(p_body, 'body', 2000);
  perform app.rate_limit(v_me, 'send_community_message', 30, interval '1 minute');
  insert into public.community_messages (community_id, sender_id, body)
  values (p_cid, v_me, v_text)
  returning id into v_id;
  v_msg := app.community_message_json(v_id);
  -- 推播給全體成員（含發送者本人，前端依 id 去重）；交易 commit 後才送出。
  perform app.broadcast(
    array(select m.user_id from public.community_members m where m.community_id = p_cid),
    'community.message',
    jsonb_build_object('message', v_msg));
  return v_msg;
end $$;

-- ------------------------------------------------------------
-- 目標
-- ------------------------------------------------------------
create or replace function public.api_list_goals(p_cid bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_member(p_cid, v_me);
  return coalesce((
    select jsonb_agg(app.goal_json(v_me, g.id) order by g.created_at desc, g.id desc)
    from public.community_goals g where g.community_id = p_cid), '[]'::jsonb);
end $$;

create or replace function public.api_create_goal(p_cid bigint, p_body jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_title text;
  v_titles text[];
  v_desc text;
  v_due date;
  v_gid bigint;
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_admin(p_cid, v_me);
  v_title := app.req_text(p_body, 'title', 100);
  v_titles := app.cc_item_titles(p_body -> 'items');
  v_desc := app.req_text(p_body, 'description', 2000, true);
  v_due := app.cc_opt_date(p_body, 'due_date');
  insert into public.community_goals (community_id, title, description, due_date, created_by)
  values (p_cid, v_title, v_desc, v_due, v_me)
  returning id into v_gid;
  insert into public.goal_items (goal_id, title, position)
  select v_gid, t.title, (t.ord - 1)::int from unnest(v_titles) with ordinality t(title, ord);
  return app.goal_json(v_me, v_gid);
end $$;

create or replace function public.api_update_goal(p_cid bigint, p_gid bigint, p_body jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_row public.community_goals;
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_admin(p_cid, v_me);
  select g.* into v_row from public.community_goals g
   where g.id = p_gid and g.community_id = p_cid for update;
  if v_row.id is null then
    perform app.fail(404, 'goal_not_found', '找不到目標');
  end if;
  if p_body ? 'title' then
    v_row.title := app.req_text(p_body, 'title', 100);
  end if;
  if p_body ? 'description' then
    v_row.description := app.req_text(p_body, 'description', 2000, true);
  end if;
  if p_body ? 'due_date' then
    v_row.due_date := app.cc_opt_date(p_body, 'due_date');
  end if;
  update public.community_goals g
     set title = v_row.title, description = v_row.description, due_date = v_row.due_date
   where g.id = p_gid;
  return app.goal_json(v_me, p_gid);
end $$;

create or replace function public.api_delete_goal(p_cid bigint, p_gid bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_admin(p_cid, v_me);
  -- goal_items、goal_item_completions 由 FK on delete cascade 一併刪除
  delete from public.community_goals g where g.id = p_gid and g.community_id = p_cid;
  if not found then
    perform app.fail(404, 'goal_not_found', '找不到目標');
  end if;
end $$;

create or replace function public.api_add_goal_item(p_cid bigint, p_gid bigint, p_body jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_gid bigint;
  v_title text;
  v_count int;
  v_pos int;
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_admin(p_cid, v_me);
  -- 先鎖住目標，再計算項目數與下一個 position，避免並行新增超過上限或 position 重複
  select g.id into v_gid from public.community_goals g
   where g.id = p_gid and g.community_id = p_cid for update;
  if v_gid is null then
    perform app.fail(404, 'goal_not_found', '找不到目標');
  end if;
  v_title := app.req_text(p_body, 'title', 100);
  select count(*)::int, coalesce(max(i.position), -1) + 1 into v_count, v_pos
    from public.goal_items i where i.goal_id = p_gid;
  if v_count >= 30 then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  insert into public.goal_items (goal_id, title, position) values (p_gid, v_title, v_pos);
  return app.goal_json(v_me, p_gid);
end $$;

create or replace function public.api_delete_goal_item(p_cid bigint, p_item_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_gid bigint;
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_admin(p_cid, v_me);
  select i.goal_id into v_gid from public.goal_items i
    join public.community_goals g on g.id = i.goal_id
   where i.id = p_item_id and g.community_id = p_cid;
  if v_gid is null then
    perform app.fail(404, 'item_not_found', '找不到項目');
  end if;
  delete from public.goal_items i where i.id = p_item_id;
  return app.goal_json(v_me, v_gid);
end $$;

create or replace function public.api_complete_goal_item(p_cid bigint, p_item_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_gid bigint;
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_member(p_cid, v_me);
  select i.goal_id into v_gid from public.goal_items i
    join public.community_goals g on g.id = i.goal_id
   where i.id = p_item_id and g.community_id = p_cid;
  if v_gid is null then
    perform app.fail(404, 'item_not_found', '找不到項目');
  end if;
  insert into public.goal_item_completions (item_id, user_id) values (p_item_id, v_me)
  on conflict (item_id, user_id) do nothing;
  return app.goal_json(v_me, v_gid);
end $$;

create or replace function public.api_uncomplete_goal_item(p_cid bigint, p_item_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_gid bigint;
begin
  perform app.cc_community_or_404(p_cid);
  perform app.cc_require_member(p_cid, v_me);
  select i.goal_id into v_gid from public.goal_items i
    join public.community_goals g on g.id = i.goal_id
   where i.id = p_item_id and g.community_id = p_cid;
  if v_gid is null then
    perform app.fail(404, 'item_not_found', '找不到項目');
  end if;
  delete from public.goal_item_completions c where c.item_id = p_item_id and c.user_id = v_me;
  return app.goal_json(v_me, v_gid);
end $$;

-- ------------------------------------------------------------
-- 權限：app helper 不對 client 開放；14 支 RPC 只給 authenticated
-- ------------------------------------------------------------
revoke all on function app.cc_community_or_404(bigint) from public, anon, authenticated;
revoke all on function app.cc_require_member(bigint, bigint) from public, anon, authenticated;
revoke all on function app.cc_require_admin(bigint, bigint) from public, anon, authenticated;
revoke all on function app.cc_require_viewer(bigint, bigint) from public, anon, authenticated;
revoke all on function app.cc_opt_bool(jsonb, text) from public, anon, authenticated;
revoke all on function app.cc_opt_date(jsonb, text) from public, anon, authenticated;
revoke all on function app.cc_item_titles(jsonb) from public, anon, authenticated;
revoke all on function app.announcement_json(bigint) from public, anon, authenticated;
revoke all on function app.community_message_json(bigint) from public, anon, authenticated;
revoke all on function app.goal_json(bigint, bigint) from public, anon, authenticated;

revoke all on function public.api_list_announcements(bigint) from public, anon;
revoke all on function public.api_create_announcement(bigint, jsonb) from public, anon;
revoke all on function public.api_update_announcement(bigint, bigint, jsonb) from public, anon;
revoke all on function public.api_delete_announcement(bigint, bigint) from public, anon;
revoke all on function public.api_list_community_messages(bigint, jsonb) from public, anon;
revoke all on function public.api_send_community_message(bigint, jsonb) from public, anon;
revoke all on function public.api_list_goals(bigint) from public, anon;
revoke all on function public.api_create_goal(bigint, jsonb) from public, anon;
revoke all on function public.api_update_goal(bigint, bigint, jsonb) from public, anon;
revoke all on function public.api_delete_goal(bigint, bigint) from public, anon;
revoke all on function public.api_add_goal_item(bigint, bigint, jsonb) from public, anon;
revoke all on function public.api_delete_goal_item(bigint, bigint) from public, anon;
revoke all on function public.api_complete_goal_item(bigint, bigint) from public, anon;
revoke all on function public.api_uncomplete_goal_item(bigint, bigint) from public, anon;

grant execute on function public.api_list_announcements(bigint) to authenticated;
grant execute on function public.api_create_announcement(bigint, jsonb) to authenticated;
grant execute on function public.api_update_announcement(bigint, bigint, jsonb) to authenticated;
grant execute on function public.api_delete_announcement(bigint, bigint) to authenticated;
grant execute on function public.api_list_community_messages(bigint, jsonb) to authenticated;
grant execute on function public.api_send_community_message(bigint, jsonb) to authenticated;
grant execute on function public.api_list_goals(bigint) to authenticated;
grant execute on function public.api_create_goal(bigint, jsonb) to authenticated;
grant execute on function public.api_update_goal(bigint, bigint, jsonb) to authenticated;
grant execute on function public.api_delete_goal(bigint, bigint) to authenticated;
grant execute on function public.api_add_goal_item(bigint, bigint, jsonb) to authenticated;
grant execute on function public.api_delete_goal_item(bigint, bigint) to authenticated;
grant execute on function public.api_complete_goal_item(bigint, bigint) to authenticated;
grant execute on function public.api_uncomplete_goal_item(bigint, bigint) to authenticated;
