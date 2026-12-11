-- T11 discover：探索、搜尋、媒合候選（5 個方法中的 4 支 RPC；getRecommendations／searchPeople／searchAll 的人物部分
-- 共用 api_match_candidates，計分與排序在 client，見 backend plan §1.4）。對照 mock/handlers/discover.ts、spec §7.5、§5.11。
--
-- 約定同 20261211000110_core_helpers.sql：
--   * 每支 public.api_* 都是 SECURITY DEFINER、set search_path = ''，第一行 `v_me bigint := app.require_me()`。
--   * 錯誤一律 perform app.fail(status, code, detail)；detail 與 mock 相同。
--   * 文字比對一律用 strpos(lower(x), needle)，不用 LIKE／ILIKE，所以使用者輸入的 % 與 _ 沒有萬用字元效果，也不需要跳脫。
--   * 封鎖必須在伺服器端判定（client 不能知道誰封鎖了自己）：候選集與主題人數排除自己、停用者、雙向封鎖者；
--     論壇貼文與社群的搜尋不過濾封鎖（作者照常顯示，與 mock 一致）。

-- ------------------------------------------------------------
-- 內部 helper（revoke 在檔尾）
-- ------------------------------------------------------------

-- 探索可見的人：啟用中、不是自己、沒有任一方向的封鎖。
create or replace function app.discover_visible(p_me bigint, p_uid bigint) returns boolean
language sql stable set search_path = '' as $$
  select p_uid <> p_me
    and exists (select 1 from public.profiles p where p.id = p_uid and p.is_active)
    and not app.is_blocked_either(p_me, p_uid)
$$;

-- 使用者是否有名稱相符的標籤（比對 trim＋忽略大小寫）；p_kind 為 null 代表不限 have／want。
create or replace function app.user_has_tag(p_uid bigint, p_name text, p_cats text[], p_kind text default null)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1
    from public.user_tags ut
    join public.tags t on t.id = ut.tag_id
    where ut.user_id = p_uid
      and t.category = any (p_cats)
      and (p_kind is null or ut.kind = p_kind)
      and lower(app.strip_text(t.name)) = lower(app.strip_text(p_name)))
$$;

-- spec §5.11 人物主題規則（mock/logic/topics.ts userMatchesTopic）；不認得的主題 → false。
create or replace function app.topic_user_match(p_topic text, p_uid bigint) returns boolean
language sql stable set search_path = '' as $$
  select case p_topic
    when 'course' then exists (
      select 1 from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = p_uid and t.category = 'course' and ut.kind = 'have')
    when 'language' then exists (  -- have 或 want 皆可
      select 1 from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = p_uid and t.category = 'language')
    when 'skill' then exists (
      select 1 from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = p_uid and t.category = 'skill' and ut.kind = 'have')
    when 'interest' then exists (
      select 1 from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = p_uid and t.category in ('interest', 'sport') and ut.kind = 'have')
    when 'project' then exists (
      select 1 from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = p_uid and t.category = 'need' and t.name in ('專案合作', '找分組組員'))
    else false
  end
$$;

-- spec §7.5 貼文 post_count 規則（mock/logic/topics.ts postMatchesTopic）。
create or replace function app.topic_post_match(p_topic text, p_post_id bigint) returns boolean
language sql stable set search_path = '' as $$
  select case p_topic
    when 'course' then exists (select 1 from public.posts p where p.id = p_post_id and p.category = 'course')
    when 'language' then exists (select 1 from public.posts p where p.id = p_post_id and p.category = 'language')
    when 'skill' then exists (
      select 1 from public.post_tags pt join public.tags t on t.id = pt.tag_id
      where pt.post_id = p_post_id and t.category = 'skill')
    when 'interest' then exists (select 1 from public.posts p where p.id = p_post_id and p.category = 'interest')
    when 'project' then exists (select 1 from public.posts p where p.id = p_post_id and p.category = 'recruit')
    else false
  end
$$;

-- ------------------------------------------------------------
-- api_match_candidates(p_query)
-- ------------------------------------------------------------
-- p_query：purpose（recommend｜search，必填）＋PeopleQuery 的篩選欄位（q、course、skill、interest、language、need、
-- school、department、grade、mode、slot、topic）；sort／page／page_size 由 client 處理，這裡忽略。
-- 回傳 { me: UserCard, items: [{ card: UserCard(match=null), completed, created_at }] }，items 依 id 遞減。
--   recommend：另外排除已連結與任一方向 pending 的人。search：不排除。
create or replace function public.api_match_candidates(p_query jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_purpose text;
  v_needle text;
  v_course text;
  v_skill text;
  v_interest text;
  v_language text;
  v_need text;
  v_school text;
  v_department text;
  v_grade text;
  v_mode text;
  v_slot text;
  v_topic text;
  v_items jsonb;
begin
  if p_query is null or jsonb_typeof(p_query) <> 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_purpose := p_query ->> 'purpose';
  if v_purpose is null or v_purpose not in ('recommend', 'search') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;

  -- 空字串視為沒給（mock 以 truthy 判斷）。q 另外 trim＋小寫。
  v_needle := lower(app.strip_text(p_query ->> 'q'));
  v_course := nullif(p_query ->> 'course', '');
  v_skill := nullif(p_query ->> 'skill', '');
  v_interest := nullif(p_query ->> 'interest', '');
  v_language := nullif(p_query ->> 'language', '');
  v_need := nullif(p_query ->> 'need', '');
  v_school := nullif(p_query ->> 'school', '');
  v_department := nullif(p_query ->> 'department', '');
  v_grade := nullif(p_query ->> 'grade', '');
  v_mode := nullif(p_query ->> 'mode', '');
  v_slot := nullif(p_query ->> 'slot', '');
  v_topic := nullif(p_query ->> 'topic', '');

  select coalesce(jsonb_agg(jsonb_build_object(
           'card', app.user_card(v_me, p.id),
           'completed', app.profile_completed(p.id),
           'created_at', p.created_at) order by p.id desc), '[]'::jsonb)
    into v_items
    from public.profiles p
   where app.discover_visible(v_me, p.id)
     and (v_purpose = 'search' or app.connection_status(v_me, p.id) = 'none')
     and (v_needle = ''
          or strpos(lower(p.nickname), v_needle) > 0
          or strpos(lower(p.username), v_needle) > 0
          or strpos(lower(p.school), v_needle) > 0
          or strpos(lower(p.department), v_needle) > 0
          or strpos(lower(p.bio), v_needle) > 0
          or exists (select 1 from public.user_tags ut join public.tags t on t.id = ut.tag_id
                      where ut.user_id = p.id and strpos(lower(t.name), v_needle) > 0))
     and (v_course is null or app.user_has_tag(p.id, v_course, array['course'], 'have'))
     and (v_skill is null or app.user_has_tag(p.id, v_skill, array['skill'], 'have'))
     and (v_interest is null or app.user_has_tag(p.id, v_interest, array['interest', 'sport'], 'have'))
     and (v_language is null or app.user_has_tag(p.id, v_language, array['language'], 'have'))
     and (v_need is null or app.user_has_tag(p.id, v_need, array['need'], null))
     and (v_school is null or strpos(lower(p.school), lower(v_school)) > 0)
     and (v_department is null or strpos(lower(p.department), lower(v_department)) > 0)
     and (v_grade is null or p.grade = v_grade)
     and (v_mode is null or v_mode = any (p.collab_modes))
     and (v_slot is null
          or case when v_slot = 'flexible'
                  then 'flexible' = any (p.time_slots)
                  else v_slot = any (p.time_slots) or 'flexible' = any (p.time_slots) end)
     and (v_topic is null or app.topic_user_match(v_topic, p.id));

  return jsonb_build_object('me', app.user_card(v_me, v_me), 'items', v_items);
end $$;

-- ------------------------------------------------------------
-- api_search(p_query)：貼文與社群（人物部分由 client 走 api_match_candidates）
-- ------------------------------------------------------------
-- p_query：q（必填，trim 後 1–50 字元）、type（all｜people｜posts｜communities，預設 all）、limit（預設 6、夾 1–20）。
-- type 不是 all 或對應類別時，該類別回 [] 與 total 0。檢查順序（同 mock）：q → type。
create or replace function public.api_search(p_query jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_raw text;
  v_needle text;
  v_type text;
  v_limit int;
  v_posts jsonb := '[]'::jsonb;
  v_posts_total bigint := 0;
  v_comms jsonb := '[]'::jsonb;
  v_comms_total bigint := 0;
begin
  if p_query is null or jsonb_typeof(p_query) <> 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_raw := app.strip_text(p_query ->> 'q');
  if char_length(v_raw) < 1 or char_length(v_raw) > 50 then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_needle := lower(v_raw);
  v_type := coalesce(p_query ->> 'type', 'all');
  if v_type not in ('all', 'people', 'posts', 'communities') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_limit := least(greatest(floor(coalesce(nullif(p_query ->> 'limit', '')::numeric, 6)), 1), 20)::int;

  if v_type in ('all', 'posts') then
    with hits as (
      select p.id, row_number() over (order by p.created_at desc, p.id desc) as rn
      from public.posts p
      where strpos(lower(p.title), v_needle) > 0
         or strpos(lower(p.body), v_needle) > 0
         or exists (select 1 from public.post_tags pt join public.tags t on t.id = pt.tag_id
                     where pt.post_id = p.id and strpos(lower(t.name), v_needle) > 0)
    )
    select (select count(*) from hits),
           coalesce(jsonb_agg(app.post_summary(v_me, h.id) order by h.rn), '[]'::jsonb)
      into v_posts_total, v_posts
      from hits h
     where h.rn <= v_limit;
  end if;

  if v_type in ('all', 'communities') then
    -- 社群依成員數遞減，同數依 id 遞減；私密社群也在簡介層級可見（backend plan §3.2）
    with hits as (
      select c.id,
             row_number() over (
               order by (select count(*) from public.community_members m where m.community_id = c.id) desc, c.id desc) as rn
      from public.communities c
      where strpos(lower(c.name), v_needle) > 0
         or strpos(lower(c.description), v_needle) > 0
         or exists (select 1 from public.community_tags ct join public.tags t on t.id = ct.tag_id
                     where ct.community_id = c.id and strpos(lower(t.name), v_needle) > 0)
    )
    select (select count(*) from hits),
           coalesce(jsonb_agg(app.community_summary(v_me, h.id) order by h.rn), '[]'::jsonb)
      into v_comms_total, v_comms
      from hits h
     where h.rn <= v_limit;
  end if;

  return jsonb_build_object(
    'posts', v_posts,
    'posts_total', v_posts_total,
    'communities', v_comms,
    'communities_total', v_comms_total);
end $$;

-- ------------------------------------------------------------
-- api_get_topic_stats()：5 個主題的人數與貼文數（順序同 constants.ts EXPLORE_TOPICS）
-- ------------------------------------------------------------
create or replace function public.api_get_topic_stats() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
begin
  return (
    select jsonb_agg(jsonb_build_object(
             'topic', t.key,
             'people_count', (select count(*) from public.profiles p
                               where app.discover_visible(v_me, p.id) and app.topic_user_match(t.key, p.id)),
             'post_count', (select count(*) from public.posts po where app.topic_post_match(t.key, po.id)))
           order by t.ord)
    from (values (1, 'course'), (2, 'language'), (3, 'skill'), (4, 'interest'), (5, 'project')) as t(ord, key)
  );
end $$;

-- ------------------------------------------------------------
-- api_get_public_peers(p_limit)：最新註冊且 profile 已完成的使用者（不依 viewer，不過濾封鎖）
-- ------------------------------------------------------------
-- plan §3.1：redesign 後沒有頁面呼叫，只授權 authenticated（刻意偏離 spec §7.5 的公開端點）。
-- p_limit 預設 40、夾 1–60；total_users＝啟用中的使用者數。
create or replace function public.api_get_public_peers(p_limit int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_limit int := least(greatest(coalesce(p_limit, 40), 1), 60);
begin
  return jsonb_build_object(
    'total_users', (select count(*) from public.profiles p where p.is_active),
    'peers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id,
               'nickname', x.nickname,
               'avatar_url', x.avatar_url,
               'headline_tag', (
                 select t.name
                 from public.user_tags ut join public.tags t on t.id = ut.tag_id
                 where ut.user_id = x.id and ut.kind = 'have' and t.category <> 'trait'
                 order by ut.id
                 limit 1)) order by x.rn)
      from (
        select p.id, p.nickname, p.avatar_url,
               row_number() over (order by p.created_at desc, p.id desc) as rn
        from public.profiles p
        where p.is_active and app.profile_completed(p.id)
      ) x
      where x.rn <= v_limit
    ), '[]'::jsonb));
end $$;

-- ------------------------------------------------------------
-- 權限
-- ------------------------------------------------------------
revoke all on function app.discover_visible(bigint, bigint) from public;
revoke all on function app.user_has_tag(bigint, text, text[], text) from public;
revoke all on function app.topic_user_match(text, bigint) from public;
revoke all on function app.topic_post_match(text, bigint) from public;

revoke all on function public.api_match_candidates(jsonb) from public, anon;
revoke all on function public.api_search(jsonb) from public, anon;
revoke all on function public.api_get_topic_stats() from public, anon;
revoke all on function public.api_get_public_peers(int) from public, anon;

grant execute on function public.api_match_candidates(jsonb) to authenticated;
grant execute on function public.api_search(jsonb) to authenticated;
grant execute on function public.api_get_topic_stats() to authenticated;
grant execute on function public.api_get_public_peers(int) to authenticated;
