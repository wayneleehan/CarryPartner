-- T4 profile＋users：我的 Profile 與標籤（§7.2）、他人 Profile／收藏／封鎖／檢舉／Badge（§7.3、§7.4）。
-- 19 支 public.api_* RPC＋3 支 app helper（badge_label、badge_summaries、user_tag_json）。
-- 行為、錯誤碼、detail 與檢查順序對照 frontend/src/api/mock/handlers/{profile,users}.ts。
--
-- 與計畫文字的差異（以 mock 為準）：
--   * api_get_profile 只在「對方封鎖我」時回 404 user_not_found；我封鎖對方時仍可查看，由 is_blocked_by_me 標示
--     （前端需要它顯示「解除封鎖」）。mock handlers/users.ts getProfile 即是如此。
--   * api_report_user 的 detail 加上 2000 字上限（mock 沒有上限；reports.detail 為無上限 text，補上避免濫用）。

-- ------------------------------------------------------------
-- app helper（全部 revoke from public；client 無法直接呼叫）
-- ------------------------------------------------------------
create or replace function app.badge_label(p_type text) returns text
language sql immutable set search_path = '' as $$
  select case p_type
    when 'explainer' then '超會解說'
    when 'reliable' then '準時可靠'
    when 'efficient' then '效率超高'
    when 'communicator' then '溝通順暢'
    when 'presenter' then '報告高手'
    when 'humorous' then '幽默風趣'
    when 'helpful' then '熱心助人'
    when 'meticulous' then '細心周到'
    when 'leader' then '帶隊能力'
    when 'creative' then '點子王'
  end
$$;

-- BadgeSummary[]：只列出「未隱藏數量 > 0」的類型，順序同 BADGE_META；given_by_me 含已隱藏的紀錄（同 mock profile serializer）。
create or replace function app.badge_summaries(p_viewer bigint, p_target bigint) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'badge_type', m.t,
      'label', app.badge_label(m.t),
      'count', c.n,
      'given_by_me', exists (
        select 1 from public.badges b
        where b.receiver_id = p_target and b.giver_id = p_viewer and b.badge_type = m.t)
    ) order by m.ord), '[]'::jsonb)
  from unnest(array['explainer', 'reliable', 'efficient', 'communicator', 'presenter',
                    'humorous', 'helpful', 'meticulous', 'leader', 'creative']) with ordinality m(t, ord)
  cross join lateral (
    select count(*)::int as n from public.badges b
    where b.receiver_id = p_target and b.badge_type = m.t and not b.hidden
  ) c
  where c.n > 0
$$;

-- UserTag：{id, tag: TagRef, kind, note}
create or replace function app.user_tag_json(p_ut public.user_tags) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p_ut.id,
    'tag', app.tag_refs(array[p_ut.tag_id]) -> 0,
    'kind', p_ut.kind,
    'note', p_ut.note)
$$;

revoke all on function app.badge_label(text) from public;
revoke all on function app.badge_summaries(bigint, bigint) from public;
revoke all on function app.user_tag_json(public.user_tags) from public;

-- 圖片網址欄位（avatar_url／image_url／cover_url）只收 null、空字串、/demo/ 站內路徑，
-- 或自家 Supabase Storage public bucket 的網址（https://<host>/storage/v1/object/public/images/…，
-- 與 frontend uploads.ts 的 getPublicUrl 一致；本機 supabase start 的網址是 http://127.0.0.1／localhost，一併放行）。
-- 擋任意外部網址（追蹤像素）、http:、javascript:、data:、//host 等。其他 migration 共用。
create or replace function app.check_image_url(p_url text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_url is not null and p_url <> ''
     and p_url !~ '^(/demo/|https://[^/@?#[:space:]]+/storage/v1/object/public/images/|http://(localhost|127\.0\.0\.1)(:[0-9]+)?/storage/v1/object/public/images/)' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
end $$;
revoke all on function app.check_image_url(text) from public;

-- ============================================================
-- 我的 Profile 與標籤（spec §7.2）
-- ============================================================

-- 只更新有給的欄位；JSON null 視為沒給（avatar_url 例外：null 代表清除頭像）。
create or replace function public.api_update_profile(p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_nick text;
  v_school text;
  v_dept text;
  v_grade text;
  v_bio text;
  v_modes text[];
  v_slots text[];
  v_avatar text;
  v_has_avatar boolean;
  v_el text;
begin
  if jsonb_typeof(p_body) is distinct from 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;

  if jsonb_typeof(p_body -> 'nickname') is not null and jsonb_typeof(p_body -> 'nickname') <> 'null' then
    if jsonb_typeof(p_body -> 'nickname') <> 'string' then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_nick := app.strip_text(p_body ->> 'nickname');
    if char_length(v_nick) < 1 or char_length(v_nick) > 30 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;

  if jsonb_typeof(p_body -> 'school') is not null and jsonb_typeof(p_body -> 'school') <> 'null' then
    if jsonb_typeof(p_body -> 'school') <> 'string' or char_length(p_body ->> 'school') > 50 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_school := p_body ->> 'school';
  end if;

  if jsonb_typeof(p_body -> 'department') is not null and jsonb_typeof(p_body -> 'department') <> 'null' then
    if jsonb_typeof(p_body -> 'department') <> 'string' or char_length(p_body ->> 'department') > 50 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_dept := p_body ->> 'department';
  end if;

  if jsonb_typeof(p_body -> 'grade') is not null and jsonb_typeof(p_body -> 'grade') <> 'null' then
    if jsonb_typeof(p_body -> 'grade') <> 'string'
       or (p_body ->> 'grade') not in ('', '大一', '大二', '大三', '大四', '大五以上', '碩士', '博士', '其他') then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_grade := p_body ->> 'grade';
  end if;

  if jsonb_typeof(p_body -> 'bio') is not null and jsonb_typeof(p_body -> 'bio') <> 'null' then
    if jsonb_typeof(p_body -> 'bio') <> 'string' or char_length(p_body ->> 'bio') > 500 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_bio := p_body ->> 'bio';
  end if;

  if jsonb_typeof(p_body -> 'collab_modes') is not null and jsonb_typeof(p_body -> 'collab_modes') <> 'null' then
    if jsonb_typeof(p_body -> 'collab_modes') <> 'array' then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_modes := '{}';
    for v_el in select jsonb_array_elements_text(p_body -> 'collab_modes') loop
      if v_el is null or v_el not in ('one_on_one', 'group', 'online', 'offline') then
        perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
      end if;
      v_modes := v_modes || v_el;
    end loop;
  end if;

  if jsonb_typeof(p_body -> 'time_slots') is not null and jsonb_typeof(p_body -> 'time_slots') <> 'null' then
    if jsonb_typeof(p_body -> 'time_slots') <> 'array' then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_slots := '{}';
    for v_el in select jsonb_array_elements_text(p_body -> 'time_slots') loop
      if v_el is null or v_el not in ('weekday_day', 'weekday_night', 'weekend_day', 'weekend_night', 'flexible') then
        perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
      end if;
      v_slots := v_slots || v_el;
    end loop;
  end if;

  v_has_avatar := p_body ? 'avatar_url';
  if v_has_avatar and jsonb_typeof(p_body -> 'avatar_url') <> 'null' then
    if jsonb_typeof(p_body -> 'avatar_url') <> 'string' or char_length(p_body ->> 'avatar_url') > 500 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_avatar := p_body ->> 'avatar_url';
    -- 原樣送回目前的頭像（例如 Google 登入帶入的網址）不重新檢查，否則存檔表單會被擋。
    if v_avatar is distinct from (select p0.avatar_url from public.profiles p0 where p0.id = v_me) then
      perform app.check_image_url(v_avatar);
    end if;
  end if;

  update public.profiles p set
    nickname = coalesce(v_nick, p.nickname),
    school = coalesce(v_school, p.school),
    department = coalesce(v_dept, p.department),
    grade = coalesce(v_grade, p.grade),
    bio = coalesce(v_bio, p.bio),
    collab_modes = coalesce(v_modes, p.collab_modes),
    time_slots = coalesce(v_slots, p.time_slots),
    avatar_url = case when v_has_avatar then v_avatar else p.avatar_url end
  where p.id = v_me;

  return app.me_json(v_me);
end $$;

-- 依類別順序（§5.2，need 殿後）再依 id。
create or replace function public.api_list_my_tags() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  return coalesce((
    select jsonb_agg(app.user_tag_json(ut) order by
      array_position(array['course', 'skill', 'language', 'sport', 'interest', 'trait', 'need']::text[], t.category),
      ut.id)
    from public.user_tags ut
    join public.tags t on t.id = ut.tag_id
    where ut.user_id = v_me
  ), '[]'::jsonb);
end $$;

-- 檢查順序：kind／category 格式 → trait/need 與 kind → 名稱 → note → 重複 → 上限 → 建立（先檢查、後變更）。
create or replace function public.api_add_my_tag(p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_kind text;
  v_cat text;
  v_name text;
  v_note text := '';
  v_tag bigint;
  v_ut public.user_tags;
begin
  if jsonb_typeof(p_body) is distinct from 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if jsonb_typeof(p_body -> 'kind') is distinct from 'string' or (p_body ->> 'kind') not in ('have', 'want') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_kind := p_body ->> 'kind';
  if jsonb_typeof(p_body -> 'category') is distinct from 'string' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_cat := p_body ->> 'category';
  if v_cat not in ('course', 'skill', 'sport', 'language', 'interest', 'trait', 'need') then
    perform app.fail(422, 'invalid_tag_category', '標籤類別不合法');
  end if;
  if (v_cat = 'trait' and v_kind = 'want') or (v_cat = 'need' and v_kind = 'have') then
    perform app.fail(422, 'invalid_tag_kind', '個人特質只能設為已具備，需求標籤只能設為想要');
  end if;
  if jsonb_typeof(p_body -> 'name') is distinct from 'string' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_name := app.strip_text(p_body ->> 'name');
  if char_length(v_name) < 1 or char_length(v_name) > 40 then
    perform app.fail(422, 'invalid_tag_name', '標籤名稱需為 1–40 字');
  end if;
  if jsonb_typeof(p_body -> 'note') is not null and jsonb_typeof(p_body -> 'note') <> 'null' then
    if jsonb_typeof(p_body -> 'note') <> 'string' or char_length(p_body ->> 'note') > 100 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_note := p_body ->> 'note';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('user_tags:' || v_me, 0));

  select t.id into v_tag from public.tags t where t.category = v_cat and t.name_key = lower(v_name);
  if v_tag is not null
     and exists (select 1 from public.user_tags ut where ut.user_id = v_me and ut.tag_id = v_tag and ut.kind = v_kind) then
    perform app.fail(409, 'tag_exists', '已加入過這個標籤');
  end if;
  if (select count(*) from public.user_tags ut where ut.user_id = v_me and ut.kind = v_kind) >= 40 then
    perform app.fail(422, 'too_many_tags', '每種類型最多 40 個標籤');
  end if;

  perform app.rate_limit(v_me, 'my_tag', 60, interval '1 hour');
  v_tag := app.resolve_tag(v_cat, v_name, v_me);
  insert into public.user_tags (user_id, tag_id, kind, note)
  values (v_me, v_tag, v_kind, v_note)
  returning * into v_ut;
  return app.user_tag_json(v_ut);
end $$;

-- 改名＝同類別重新解析成標籤；沒給 name 則沿用原標籤。
create or replace function public.api_update_my_tag(p_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_ut public.user_tags;
  v_cat text;
  v_kind text;
  v_name text;
  v_note text;
  v_target bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('user_tags:' || v_me, 0));

  select ut.* into v_ut from public.user_tags ut where ut.id = p_id and ut.user_id = v_me;
  if not found then
    perform app.fail(404, 'not_found', '找不到資料');
  end if;
  if jsonb_typeof(p_body) is distinct from 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  select t.category into v_cat from public.tags t where t.id = v_ut.tag_id;

  v_kind := v_ut.kind;
  if jsonb_typeof(p_body -> 'kind') is not null and jsonb_typeof(p_body -> 'kind') <> 'null' then
    if jsonb_typeof(p_body -> 'kind') <> 'string' or (p_body ->> 'kind') not in ('have', 'want') then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_kind := p_body ->> 'kind';
  end if;
  if (v_cat = 'trait' and v_kind = 'want') or (v_cat = 'need' and v_kind = 'have') then
    perform app.fail(422, 'invalid_tag_kind', '個人特質只能設為已具備，需求標籤只能設為想要');
  end if;
  if jsonb_typeof(p_body -> 'note') is not null and jsonb_typeof(p_body -> 'note') <> 'null' then
    if jsonb_typeof(p_body -> 'note') <> 'string' or char_length(p_body ->> 'note') > 100 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_note := p_body ->> 'note';
  end if;
  if jsonb_typeof(p_body -> 'name') is not null and jsonb_typeof(p_body -> 'name') <> 'null' then
    if jsonb_typeof(p_body -> 'name') <> 'string' then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_name := app.strip_text(p_body ->> 'name');
    if char_length(v_name) < 1 or char_length(v_name) > 40 then
      perform app.fail(422, 'invalid_tag_name', '標籤名稱需為 1–40 字');
    end if;
    select t.id into v_target from public.tags t where t.category = v_cat and t.name_key = lower(v_name);
  else
    v_target := v_ut.tag_id;
  end if;

  if v_target is not null
     and exists (
       select 1 from public.user_tags ut
       where ut.id <> v_ut.id and ut.user_id = v_me and ut.tag_id = v_target and ut.kind = v_kind) then
    perform app.fail(409, 'tag_exists', '已加入過這個標籤');
  end if;
  if v_kind <> v_ut.kind
     and (select count(*) from public.user_tags ut where ut.user_id = v_me and ut.kind = v_kind) >= 40 then
    perform app.fail(422, 'too_many_tags', '每種類型最多 40 個標籤');
  end if;

  if v_name is not null then
    perform app.rate_limit(v_me, 'my_tag', 60, interval '1 hour');
    v_target := app.resolve_tag(v_cat, v_name, v_me);
  end if;
  update public.user_tags ut set
    tag_id = v_target,
    kind = v_kind,
    note = coalesce(v_note, ut.note)
  where ut.id = v_ut.id
  returning * into v_ut;
  return app.user_tag_json(v_ut);
end $$;

create or replace function public.api_delete_my_tag(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  delete from public.user_tags ut where ut.id = p_id and ut.user_id = v_me;
  if not found then
    perform app.fail(404, 'not_found', '找不到資料');
  end if;
end $$;

-- p_query：{category?, q?, limit?}。排序：preset 優先 → 被使用次數遞減 → 名稱 → id。
create or replace function public.api_search_tags(p_query jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_cat text;
  v_limit int;
  v_q text;
begin
  p_query := coalesce(p_query, '{}'::jsonb);
  if jsonb_typeof(p_query) <> 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if jsonb_typeof(p_query -> 'category') is not null and jsonb_typeof(p_query -> 'category') <> 'null' then
    v_cat := p_query ->> 'category';
    if jsonb_typeof(p_query -> 'category') <> 'string'
       or v_cat not in ('course', 'skill', 'sport', 'language', 'interest', 'trait', 'need') then
      perform app.fail(422, 'invalid_tag_category', '標籤類別不合法');
    end if;
  end if;
  v_limit := least(greatest(floor(coalesce(nullif(p_query ->> 'limit', '')::numeric, 20)), 1), 50)::int;
  v_q := lower(app.strip_text(p_query ->> 'q'));

  return coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'category', s.category) order by s.rn)
    from (
      select t.id, t.name, t.category,
             row_number() over (order by t.is_preset desc, coalesce(u.n, 0) desc, t.name collate "C", t.id) as rn
      from public.tags t
      left join (select ut.tag_id, count(*) as n from public.user_tags ut group by ut.tag_id) u on u.tag_id = t.id
      where (v_cat is null or t.category = v_cat)
        and (v_q = '' or position(v_q in t.name_key) > 0)
      order by rn
      limit v_limit
    ) s
  ), '[]'::jsonb);
end $$;

-- ============================================================
-- 他人 Profile、收藏、封鎖、檢舉、Badge（spec §7.3、§7.4）
-- ============================================================

-- Profile＝UserCard（match 固定 null）＋bio、tags、badges、stats、connection、is_blocked_by_me。
-- 對方封鎖我 → 404；我封鎖對方仍可看（is_blocked_by_me）。
create or replace function public.api_get_profile(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_bio text;
begin
  select p.bio into v_bio from public.profiles p where p.id = p_id and p.is_active;
  if not found
     or exists (select 1 from public.blocks k where k.blocker_id = p_id and k.blocked_id = v_me) then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;

  return app.user_card(v_me, p_id) || jsonb_build_object(
    'bio', v_bio,
    'tags', coalesce((
      select jsonb_agg(app.user_tag_json(ut) order by
        array_position(array['course', 'skill', 'language', 'sport', 'interest', 'trait', 'need']::text[], t.category),
        case ut.kind when 'have' then 0 else 1 end,
        ut.id)
      from public.user_tags ut
      join public.tags t on t.id = ut.tag_id
      where ut.user_id = p_id
    ), '[]'::jsonb),
    'badges', app.badge_summaries(v_me, p_id),
    'stats', jsonb_build_object(
      'connection_count', (select count(*)::int from public.connections c where c.user_a_id = p_id or c.user_b_id = p_id),
      'exchange_count', (select count(*)::int from public.exchange_records e where e.user_id = p_id or e.partner_id = p_id),
      'badge_count', (select count(*)::int from public.badges b where b.receiver_id = p_id and not b.hidden)),
    'connection', jsonb_build_object(
      'status', app.connection_status(v_me, p_id),
      'invitation_id', (app.pending_invitation_between(v_me, p_id)).id,
      'connection_id', (select c.id from public.connections c
                         where c.user_a_id = least(v_me, p_id) and c.user_b_id = greatest(v_me, p_id)),
      'purpose', (select c.purpose from public.connections c
                   where c.user_a_id = least(v_me, p_id) and c.user_b_id = greatest(v_me, p_id))),
    'is_blocked_by_me', exists (select 1 from public.blocks k where k.blocker_id = v_me and k.blocked_id = p_id));
end $$;

-- 已收藏也成功（不重複寫入）。
create or replace function public.api_save_user(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  if p_id = v_me then
    perform app.fail(400, 'cannot_save_self', '不能收藏自己');
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_id and p.is_active)
     or app.is_blocked_either(v_me, p_id) then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;
  insert into public.saved_users (user_id, target_id) values (v_me, p_id) on conflict do nothing;
end $$;

create or replace function public.api_unsave_user(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  delete from public.saved_users s where s.user_id = v_me and s.target_id = p_id;
end $$;

-- 收藏時間新→舊，同時間依 target_id 遞減。
create or replace function public.api_list_saved_users() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  return coalesce((
    select jsonb_agg(app.user_card(v_me, s.target_id) order by s.created_at desc, s.target_id desc)
    from public.saved_users s
    where s.user_id = v_me
  ), '[]'::jsonb);
end $$;

-- 連帶效果：刪連結、取消兩人之間的 pending 邀請、移除雙方互相收藏。
create or replace function public.api_block_user(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  if p_id = v_me then
    perform app.fail(400, 'cannot_block_self', '不能封鎖自己');
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_id and p.is_active) then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_me, p_id) on conflict do nothing;
  delete from public.connections c
   where c.user_a_id = least(v_me, p_id) and c.user_b_id = greatest(v_me, p_id);
  update public.invitations i
     set status = 'cancelled', responded_at = app.now_tpe()
   where i.status = 'pending'
     and ((i.sender_id = v_me and i.receiver_id = p_id) or (i.sender_id = p_id and i.receiver_id = v_me));
  delete from public.saved_users s
   where (s.user_id = v_me and s.target_id = p_id) or (s.user_id = p_id and s.target_id = v_me);
end $$;

create or replace function public.api_unblock_user(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  delete from public.blocks k where k.blocker_id = v_me and k.blocked_id = p_id;
end $$;

-- 封鎖時間新→舊，同時間依 id 遞減。
create or replace function public.api_list_blocks() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  return coalesce((
    select jsonb_agg(app.user_summary(k.blocked_id) order by k.created_at desc, k.id desc)
    from public.blocks k
    where k.blocker_id = v_me
  ), '[]'::jsonb);
end $$;

-- 檢舉只存檔（v1 沒有後台審核）。檢查順序：reason → 自己 → 對象存在 → rate limit（20/日）。
create or replace function public.api_report_user(p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_target bigint;
  v_detail text := '';
  v_id bigint;
begin
  if jsonb_typeof(p_body) is distinct from 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if jsonb_typeof(p_body -> 'reason') is distinct from 'string'
     or (p_body ->> 'reason') not in ('spam', 'harassment', 'inappropriate', 'fake', 'other') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if jsonb_typeof(p_body -> 'target_user_id') is distinct from 'number' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_target := (p_body ->> 'target_user_id')::bigint;
  if jsonb_typeof(p_body -> 'detail') is not null and jsonb_typeof(p_body -> 'detail') <> 'null' then
    if jsonb_typeof(p_body -> 'detail') <> 'string' then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_detail := app.strip_text(p_body ->> 'detail');
    if char_length(v_detail) > 2000 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;
  if v_target = v_me then
    perform app.fail(400, 'cannot_report_self', '不能檢舉自己');
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_target and p.is_active) then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;
  perform app.rate_limit(v_me, 'report_user', 20, interval '1 day');
  insert into public.reports (reporter_id, target_user_id, reason, detail)
  values (v_me, v_target, p_body ->> 'reason', v_detail)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- 檢查順序：badge_type → 自己 → 對象存在 → 封鎖 → 未連結 → 重複（含已隱藏）。回傳對方更新後的 BadgeSummary[]。
create or replace function public.api_give_badge(p_user_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_type text;
  v_id bigint;
begin
  if jsonb_typeof(p_body) is distinct from 'object'
     or jsonb_typeof(p_body -> 'badge_type') is distinct from 'string'
     or (p_body ->> 'badge_type') not in ('explainer', 'reliable', 'efficient', 'communicator', 'presenter',
                                           'humorous', 'helpful', 'meticulous', 'leader', 'creative') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_type := p_body ->> 'badge_type';
  if p_user_id = v_me then
    perform app.fail(400, 'cannot_badge_self', '不能對自己送 badge');
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id and p.is_active) then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;
  if app.is_blocked_either(v_me, p_user_id) then
    perform app.fail(403, 'blocked', '目前無法送 badge');
  end if;
  if not app.is_connected(v_me, p_user_id) then
    perform app.fail(403, 'not_connected', '建立連結後才能送 badge');
  end if;
  insert into public.badges (receiver_id, giver_id, badge_type)
  values (p_user_id, v_me, v_type)
  on conflict (receiver_id, giver_id, badge_type) do nothing
  returning id into v_id;
  if v_id is null then
    perform app.fail(409, 'badge_already_given', '已經送過這個 badge');
  end if;
  return app.badge_summaries(v_me, p_user_id);
end $$;

create or replace function public.api_withdraw_badge(p_user_id bigint, p_badge_type text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  delete from public.badges b
   where b.receiver_id = p_user_id and b.giver_id = v_me and b.badge_type = p_badge_type;
  if not found then
    perform app.fail(404, 'not_found', '找不到這個 badge');
  end if;
end $$;

-- 收到的 badge（含已隱藏），新→舊，同時間依 id 遞減。
create or replace function public.api_list_my_badges() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', b.id,
      'badge_type', b.badge_type,
      'label', app.badge_label(b.badge_type),
      'giver', app.user_summary(b.giver_id),
      'created_at', to_jsonb(b.created_at),
      'hidden', b.hidden) order by b.created_at desc, b.id desc)
    from public.badges b
    where b.receiver_id = v_me
  ), '[]'::jsonb);
end $$;

create or replace function public.api_hide_my_badge(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  update public.badges b set hidden = true where b.id = p_id and b.receiver_id = v_me;
  if not found then
    perform app.fail(404, 'not_found', '找不到這個 badge');
  end if;
end $$;

create or replace function public.api_restore_my_badge(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  update public.badges b set hidden = false where b.id = p_id and b.receiver_id = v_me;
  if not found then
    perform app.fail(404, 'not_found', '找不到這個 badge');
  end if;
end $$;

-- ------------------------------------------------------------
-- 權限：只有 authenticated 可以呼叫
-- ------------------------------------------------------------
revoke all on function public.api_update_profile(jsonb) from public, anon;
revoke all on function public.api_list_my_tags() from public, anon;
revoke all on function public.api_add_my_tag(jsonb) from public, anon;
revoke all on function public.api_update_my_tag(bigint, jsonb) from public, anon;
revoke all on function public.api_delete_my_tag(bigint) from public, anon;
revoke all on function public.api_search_tags(jsonb) from public, anon;
revoke all on function public.api_get_profile(bigint) from public, anon;
revoke all on function public.api_save_user(bigint) from public, anon;
revoke all on function public.api_unsave_user(bigint) from public, anon;
revoke all on function public.api_list_saved_users() from public, anon;
revoke all on function public.api_block_user(bigint) from public, anon;
revoke all on function public.api_unblock_user(bigint) from public, anon;
revoke all on function public.api_list_blocks() from public, anon;
revoke all on function public.api_report_user(jsonb) from public, anon;
revoke all on function public.api_give_badge(bigint, jsonb) from public, anon;
revoke all on function public.api_withdraw_badge(bigint, text) from public, anon;
revoke all on function public.api_list_my_badges() from public, anon;
revoke all on function public.api_hide_my_badge(bigint) from public, anon;
revoke all on function public.api_restore_my_badge(bigint) from public, anon;

grant execute on function public.api_update_profile(jsonb) to authenticated;
grant execute on function public.api_list_my_tags() to authenticated;
grant execute on function public.api_add_my_tag(jsonb) to authenticated;
grant execute on function public.api_update_my_tag(bigint, jsonb) to authenticated;
grant execute on function public.api_delete_my_tag(bigint) to authenticated;
grant execute on function public.api_search_tags(jsonb) to authenticated;
grant execute on function public.api_get_profile(bigint) to authenticated;
grant execute on function public.api_save_user(bigint) to authenticated;
grant execute on function public.api_unsave_user(bigint) to authenticated;
grant execute on function public.api_list_saved_users() to authenticated;
grant execute on function public.api_block_user(bigint) to authenticated;
grant execute on function public.api_unblock_user(bigint) to authenticated;
grant execute on function public.api_list_blocks() to authenticated;
grant execute on function public.api_report_user(jsonb) to authenticated;
grant execute on function public.api_give_badge(bigint, jsonb) to authenticated;
grant execute on function public.api_withdraw_badge(bigint, text) to authenticated;
grant execute on function public.api_list_my_badges() to authenticated;
grant execute on function public.api_hide_my_badge(bigint) to authenticated;
grant execute on function public.api_restore_my_badge(bigint) to authenticated;
