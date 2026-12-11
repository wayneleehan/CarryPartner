-- T6 posts：論壇貼文、按讚、收藏、留言（14 支 public.api_* RPC＋app 層 serializer）。
-- 行為、錯誤碼、detail、檢查順序逐行對照 frontend/src/api/mock/handlers/posts.ts 與 mock/serializers/content.ts。
--
-- 設計備註：
--   * 論壇內容不做封鎖過濾（作者照常顯示，plan Review Focus #2），所以這裡沒有 is_blocked_either。
--   * 標籤順序：TagRef[] 依 tag id 遞增（app.tag_refs 的約定）；mock 是依貼文標籤的寫入順序，
--     只在「貼文掛了舊標籤與新標籤」時才會不同，前端不依賴此順序。
--   * 讀取型 RPC 不加鎖（PostgREST 的 GET 會用唯讀交易）；寫入型 RPC 以 for key share／for update
--     鎖住貼文，避免與 delete 競態。
--   * 寫入時間用 app.now_tpe()；rate limit key：create_post 20/時、add_comment 60/時（plan §3.4）。

-- ------------------------------------------------------------
-- 內部 helper（revoke 見檔尾）
-- ------------------------------------------------------------
-- 貼文類別對子分類（constants.ts POST_SUBCATEGORIES）：類別不存在 → 422 validation_error；
-- 子分類不屬於該類別 → 422 invalid_subcategory。
create or replace function app.post_check_subcategory(p_category text, p_sub text) returns void
language plpgsql set search_path = '' as $$
declare
  v_list text[];
begin
  v_list := case p_category
    when 'course' then array['課程問題', '觀念討論', '筆記分享', '資源交流', '考試準備']
    when 'interest' then array['攝影交流', '運動交流', '音樂交流', '旅行交流', '其他興趣']
    when 'language' then array['日文口說', '英文練習', '韓文交流', '其他語言']
    when 'recruit' then array['尋找專案組員', '尋找設計或剪輯夥伴', '找活動夥伴', '找讀書夥伴']
  end;
  if v_list is null then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if p_sub is null or not (p_sub = any (v_list)) then
    perform app.fail(422, 'invalid_subcategory', '子分類不屬於此分類');
  end if;
end $$;

-- 招募人數：只有 recruit 可填（1–50 的整數）；其他類別給非 null 值 → 422 headcount_not_allowed。
-- p_raw 為 SQL null（沒給）或 JSON null 都視為沒填。
create or replace function app.post_headcount(p_category text, p_raw jsonb) returns int
language plpgsql set search_path = '' as $$
declare
  v_num numeric;
begin
  if p_raw is null or jsonb_typeof(p_raw) = 'null' then
    return null;
  end if;
  if p_category <> 'recruit' then
    perform app.fail(422, 'headcount_not_allowed', '只有招募貼文可以設定招募人數');
  end if;
  if jsonb_typeof(p_raw) <> 'number' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_num := (p_raw #>> '{}')::numeric;
  if v_num <> trunc(v_num) or v_num < 1 or v_num > 50 then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  return v_num::int;
end $$;

-- time_slots：SQL null（沒給）→ '{}'；必須是由合法時段字串組成的陣列，否則 422 validation_error。
create or replace function app.post_time_slots(p jsonb) returns text[]
language plpgsql set search_path = '' as $$
declare
  v_el jsonb;
  v_out text[] := '{}';
begin
  if p is null then
    return v_out;
  end if;
  if jsonb_typeof(p) <> 'array' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  for v_el in select e from jsonb_array_elements(p) e loop
    if jsonb_typeof(v_el) <> 'string'
       or not ((v_el #>> '{}') = any (array['weekday_day', 'weekday_night', 'weekend_day', 'weekend_night', 'flexible'])) then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_out := v_out || (v_el #>> '{}');
  end loop;
  return v_out;
end $$;

-- 可為 null 的字串欄位（need_type、image_url）：沒給或 JSON null → null；非字串或超過 p_max 字 → 422。不 strip（同 mock）。
create or replace function app.post_opt_text(p jsonb, p_key text, p_max int) returns text
language plpgsql set search_path = '' as $$
declare
  v jsonb := p -> p_key;
  v_text text;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v) <> 'string' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_text := v #>> '{}';
  if char_length(v_text) > p_max then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  return v_text;
end $$;

-- 貼文不存在 → 404 post_not_found。p_lock 為真時鎖住該列（for key share），寫入型 RPC 使用。
create or replace function app.require_post(p_id bigint, p_lock boolean default false) returns void
language plpgsql set search_path = '' as $$
begin
  if p_lock then
    perform 1 from public.posts p where p.id = p_id for key share;
  else
    perform 1 from public.posts p where p.id = p_id;
  end if;
  if not found then
    perform app.fail(404, 'post_not_found', '找不到此貼文');
  end if;
end $$;

-- ------------------------------------------------------------
-- 共用 serializer
-- ------------------------------------------------------------
-- PostSummary（18 個 key）；貼文不存在 → null。T11 的搜尋與探索會呼叫。
create or replace function app.post_summary(p_viewer bigint, p_post_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'author', app.user_summary(p.author_id),
    'category', p.category,
    'subcategory', p.subcategory,
    'title', p.title,
    'excerpt', case when char_length(f.flat) > 120 then left(f.flat, 120) || '…' else f.flat end,
    'need_type', p.need_type,
    'mode', p.mode,
    'time_slots', to_jsonb(p.time_slots),
    'headcount', p.headcount,
    'recruit_status', p.recruit_status,
    'image_url', p.image_url,
    'tags', app.tag_refs(array(select pt.tag_id from public.post_tags pt where pt.post_id = p.id)),
    'like_count', (select count(*) from public.post_likes l where l.post_id = p.id),
    'comment_count', (select count(*) from public.post_comments c where c.post_id = p.id),
    'liked_by_me', exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = p_viewer),
    'saved_by_me', exists (select 1 from public.saved_posts s where s.post_id = p.id and s.user_id = p_viewer),
    'created_at', p.created_at)
  from public.posts p
  cross join lateral (select regexp_replace(p.body, '[\r\n]+', '', 'g') as flat) f
  where p.id = p_post_id
$$;

-- PostDetail＝PostSummary＋body、updated_at。
create or replace function app.post_detail(p_viewer bigint, p_post_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select app.post_summary(p_viewer, p.id) || jsonb_build_object('body', p.body, 'updated_at', p.updated_at)
  from public.posts p
  where p.id = p_post_id
$$;

-- Comment（replies 由呼叫端提供）。
create or replace function app.comment_json(p_id bigint, p_replies jsonb default '[]'::jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id,
    'post_id', c.post_id,
    'author', app.user_summary(c.author_id),
    'parent_id', c.parent_id,
    'body', c.body,
    'created_at', c.created_at,
    'replies', coalesce(p_replies, '[]'::jsonb))
  from public.post_comments c
  where c.id = p_id
$$;

-- 一層回覆樹：頂層與各自的回覆都依 created_at、id 舊→新。
create or replace function app.post_comment_tree(p_post_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(
    app.comment_json(
      top.id,
      (select coalesce(jsonb_agg(app.comment_json(r.id) order by r.created_at, r.id), '[]'::jsonb)
         from public.post_comments r
        where r.parent_id = top.id))
    order by top.created_at, top.id), '[]'::jsonb)
  from public.post_comments top
  where top.post_id = p_post_id and top.parent_id is null
$$;

create or replace function app.post_like_out(p_post_id bigint, p_me bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'like_count', (select count(*) from public.post_likes l where l.post_id = p_post_id),
    'liked_by_me', exists (select 1 from public.post_likes l where l.post_id = p_post_id and l.user_id = p_me))
$$;

-- ------------------------------------------------------------
-- 列表與詳情
-- ------------------------------------------------------------
-- 篩選：q（title／body／標籤名稱「包含」，不分大小寫）、category、subcategory、tag（標籤名稱等於，依 name_key）、
-- tag_category、need_type、mode（online 同時包含 any；offline 同理）、recruit_status、author_id、
-- sort＝newest（預設）／popular（like＋comment 數遞減，同分維持新→舊）、page、page_size。空字串視為沒給。
create or replace function public.api_list_posts(p_query jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_q jsonb := coalesce(p_query, '{}'::jsonb);
  v_page int;
  v_size int;
  v_kw text := nullif(lower(app.strip_text(v_q ->> 'q')), '');
  v_tag_key text := case when coalesce(v_q ->> 'tag', '') = '' then null else lower(app.strip_text(v_q ->> 'tag')) end;
  v_tag_cat text := nullif(v_q ->> 'tag_category', '');
  v_cat text := nullif(v_q ->> 'category', '');
  v_sub text := nullif(v_q ->> 'subcategory', '');
  v_need text := nullif(v_q ->> 'need_type', '');
  v_mode text := nullif(v_q ->> 'mode', '');
  v_status text := nullif(v_q ->> 'recruit_status', '');
  v_author bigint := nullif(v_q ->> 'author_id', '')::bigint;
  v_popular boolean := (v_q ->> 'sort') = 'popular';
  v_total bigint;
  v_items jsonb;
begin
  select a.page, a.page_size into v_page, v_size from app.page_args(v_q) a;

  with f as (
    select p.id, p.created_at,
           (select count(*) from public.post_likes l where l.post_id = p.id)
             + (select count(*) from public.post_comments c where c.post_id = p.id) as score
      from public.posts p
     where (v_kw is null
            or position(v_kw in lower(p.title)) > 0
            or position(v_kw in lower(p.body)) > 0
            or exists (select 1 from public.post_tags pt join public.tags t on t.id = pt.tag_id
                        where pt.post_id = p.id and position(v_kw in lower(t.name)) > 0))
       and (v_cat is null or p.category = v_cat)
       and (v_sub is null or p.subcategory = v_sub)
       and (v_tag_key is null
            or exists (select 1 from public.post_tags pt join public.tags t on t.id = pt.tag_id
                        where pt.post_id = p.id and t.name_key = v_tag_key
                          and (v_tag_cat is null or t.category = v_tag_cat)))
       and (v_need is null or p.need_type = v_need)
       and (v_mode is null or p.mode = v_mode or p.mode = 'any')
       and (v_status is null or p.recruit_status = v_status)
       and (v_author is null or p.author_id = v_author)
  ), ranked as (
    select f.id,
           row_number() over (order by case when v_popular then f.score else 0 end desc, f.created_at desc, f.id desc) as rn
      from f
  )
  select (select count(*) from f),
         coalesce(jsonb_agg(app.post_summary(v_me, r.id) order by r.rn), '[]'::jsonb)
    into v_total, v_items
    from ranked r
   where r.rn > (v_page - 1) * v_size and r.rn <= v_page * v_size;

  return app.page_json(v_items, v_total, v_page, v_size);
end $$;

create or replace function public.api_get_post(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  perform app.require_post(p_id);
  return app.post_detail(v_me, p_id);
end $$;

-- ------------------------------------------------------------
-- 建立、編輯、招募狀態、刪除
-- ------------------------------------------------------------
-- 檢查順序（mock createPost）：mode → 類別／子分類 → title → body → headcount → （time_slots、need_type、image_url）→ 標籤。
create or replace function public.api_create_post(p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_mode text;
  v_category text;
  v_title text;
  v_text text;
  v_headcount int;
  v_slots text[];
  v_need text;
  v_image text;
  v_tag_ids bigint[];
  v_id bigint;
begin
  if p_body is null or jsonb_typeof(p_body) <> 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_mode := p_body ->> 'mode';
  if v_mode is null or not (v_mode = any (array['online', 'offline', 'any'])) then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_category := p_body ->> 'category';
  perform app.post_check_subcategory(v_category, p_body ->> 'subcategory');
  v_title := app.req_text(p_body, 'title', 100);
  v_text := app.req_text(p_body, 'body', 5000);
  v_headcount := app.post_headcount(v_category, p_body -> 'headcount');
  v_slots := app.post_time_slots(p_body -> 'time_slots');
  v_need := app.post_opt_text(p_body, 'need_type', 40);
  v_image := app.post_opt_text(p_body, 'image_url', 500);
  perform app.check_image_url(v_image);
  v_tag_ids := app.resolve_tag_inputs(p_body -> 'tags', array['course', 'skill', 'sport', 'language', 'interest'], v_me);

  perform app.rate_limit(v_me, 'create_post', 20, interval '1 hour');

  insert into public.posts (author_id, category, subcategory, title, body, need_type, mode, time_slots,
                            headcount, image_url, recruit_status)
  values (v_me, v_category, p_body ->> 'subcategory', v_title, v_text, v_need, v_mode, v_slots,
          v_headcount, v_image, case when v_category = 'recruit' then 'open' end)
  returning id into v_id;

  insert into public.post_tags (post_id, tag_id)
  select v_id, t from unnest(v_tag_ids) t group by t;

  return app.post_detail(v_me, v_id);
end $$;

-- 部分更新；tags 有給（非 null）就整組取代。
-- 檢查順序（mock updatePost）：404 → 403 not_author → mode → 類別／子分類 → title → body → headcount → … → 標籤。
create or replace function public.api_update_post(p_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_row public.posts;
  v_category text;
  v_sub text;
  v_mode text;
  v_title text;
  v_text text;
  v_raw_headcount jsonb;
  v_headcount int;
  v_slots text[];
  v_need text;
  v_image text;
  v_tag_ids bigint[];
  v_status text;
begin
  select p.* into v_row from public.posts p where p.id = p_id for update;
  if not found then
    perform app.fail(404, 'post_not_found', '找不到此貼文');
  end if;
  if v_row.author_id <> v_me then
    perform app.fail(403, 'not_author', '只有作者可以編輯此貼文');
  end if;
  perform app.rate_limit(v_me, 'update_post', 60, interval '1 hour');
  if p_body is null or jsonb_typeof(p_body) <> 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;

  v_category := coalesce(p_body ->> 'category', v_row.category);
  v_sub := coalesce(p_body ->> 'subcategory', v_row.subcategory);
  v_mode := coalesce(p_body ->> 'mode', v_row.mode);
  if not (v_mode = any (array['online', 'offline', 'any'])) then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  perform app.post_check_subcategory(v_category, v_sub);
  v_title := case when p_body ? 'title' then app.req_text(p_body, 'title', 100) else v_row.title end;
  v_text := case when p_body ? 'body' then app.req_text(p_body, 'body', 5000) else v_row.body end;
  -- 未給 headcount：仍是 recruit 則沿用舊值；改成其他分類則清為 null
  v_raw_headcount := case
    when p_body ? 'headcount' then p_body -> 'headcount'
    when v_category = 'recruit' then to_jsonb(v_row.headcount)
  end;
  v_headcount := app.post_headcount(v_category, v_raw_headcount);
  v_slots := case when p_body ? 'time_slots' then app.post_time_slots(p_body -> 'time_slots') else v_row.time_slots end;
  v_need := case when p_body ? 'need_type' then app.post_opt_text(p_body, 'need_type', 40) else v_row.need_type end;
  v_image := case when p_body ? 'image_url' then app.post_opt_text(p_body, 'image_url', 500) else v_row.image_url end;
  if p_body ? 'image_url' then
    perform app.check_image_url(v_image);
  end if;
  if coalesce(jsonb_typeof(p_body -> 'tags'), 'null') <> 'null' then
    v_tag_ids := app.resolve_tag_inputs(p_body -> 'tags', array['course', 'skill', 'sport', 'language', 'interest'], v_me);
  end if;

  -- 切換分類：離開 recruit → 清 recruit_status；進入 recruit → 設 open；留在 recruit → 沿用
  if v_category = 'recruit' then
    v_status := case when v_row.category = 'recruit' then coalesce(v_row.recruit_status, 'open') else 'open' end;
  end if;

  update public.posts p set
    category = v_category, subcategory = v_sub, title = v_title, body = v_text,
    need_type = v_need, mode = v_mode, time_slots = v_slots, headcount = v_headcount,
    image_url = v_image, recruit_status = v_status, updated_at = app.now_tpe()
  where p.id = p_id;

  if v_tag_ids is not null then
    delete from public.post_tags pt where pt.post_id = p_id;
    insert into public.post_tags (post_id, tag_id)
    select p_id, t from unnest(v_tag_ids) t group by t;
  end if;

  return app.post_detail(v_me, p_id);
end $$;

create or replace function public.api_update_post_status(p_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_row public.posts;
  v_status text := p_body ->> 'recruit_status';
begin
  select p.* into v_row from public.posts p where p.id = p_id for update;
  if not found then
    perform app.fail(404, 'post_not_found', '找不到此貼文');
  end if;
  if v_row.author_id <> v_me then
    perform app.fail(403, 'not_author', '只有作者可以編輯此貼文');
  end if;
  if v_row.category <> 'recruit' then
    perform app.fail(400, 'not_recruit_post', '只有招募貼文可以設定招募狀態');
  end if;
  if v_status is null or not (v_status = any (array['open', 'full', 'closed'])) then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  update public.posts p set recruit_status = v_status, updated_at = app.now_tpe() where p.id = p_id;
  return app.post_detail(v_me, p_id);
end $$;

-- 連同 post_tags、likes、comments、saved_posts 一起刪除（FK cascade）；invitations.post_id 設為 null（FK set null）。
create or replace function public.api_delete_post(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_author bigint;
begin
  select p.author_id into v_author from public.posts p where p.id = p_id for update;
  if not found then
    perform app.fail(404, 'post_not_found', '找不到此貼文');
  end if;
  if v_author <> v_me then
    perform app.fail(403, 'not_author', '只有作者可以刪除此貼文');
  end if;
  delete from public.posts p where p.id = p_id;
end $$;

-- ------------------------------------------------------------
-- 按讚、收藏（冪等）
-- ------------------------------------------------------------
create or replace function public.api_like_post(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  perform app.require_post(p_id, true);
  insert into public.post_likes (post_id, user_id) values (p_id, v_me) on conflict do nothing;
  return app.post_like_out(p_id, v_me);
end $$;

create or replace function public.api_unlike_post(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  perform app.require_post(p_id, true);
  delete from public.post_likes l where l.post_id = p_id and l.user_id = v_me;
  return app.post_like_out(p_id, v_me);
end $$;

create or replace function public.api_save_post(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  perform app.require_post(p_id, true);
  insert into public.saved_posts (user_id, post_id) values (v_me, p_id) on conflict do nothing;
  return jsonb_build_object('saved', true);
end $$;

create or replace function public.api_unsave_post(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  perform app.require_post(p_id, true);
  delete from public.saved_posts s where s.post_id = p_id and s.user_id = v_me;
  return jsonb_build_object('saved', false);
end $$;

-- 收藏時間新→舊，同時間 post_id 大者在前。
create or replace function public.api_list_saved_posts() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  return (
    select coalesce(jsonb_agg(app.post_summary(v_me, s.post_id) order by s.created_at desc, s.post_id desc), '[]'::jsonb)
      from public.saved_posts s
     where s.user_id = v_me);
end $$;

-- ------------------------------------------------------------
-- 留言
-- ------------------------------------------------------------
create or replace function public.api_list_comments(p_post_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  perform app.require_post(p_post_id);
  return app.post_comment_tree(p_post_id);
end $$;

-- 檢查順序（mock addComment）：404 post_not_found → body（1–1000 字）→ parent。
-- 回覆「回覆」時改掛到頂層留言（只有一層）；parent 不存在或屬於別的貼文 → 404 not_found。
create or replace function public.api_add_comment(p_post_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_text text;
  v_raw jsonb;
  v_parent_id bigint;
  v_parent public.post_comments;
  v_id bigint;
begin
  perform app.require_post(p_post_id, true);
  if p_body is null or jsonb_typeof(p_body) <> 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_text := app.req_text(p_body, 'body', 1000);

  v_raw := p_body -> 'parent_id';
  if v_raw is not null and jsonb_typeof(v_raw) <> 'null' then
    if jsonb_typeof(v_raw) <> 'number' or (v_raw #>> '{}') !~ '^[0-9]{1,18}$' then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    select c.* into v_parent from public.post_comments c
     where c.id = (v_raw #>> '{}')::bigint and c.post_id = p_post_id
     for key share;
    if not found then
      perform app.fail(404, 'not_found', '找不到要回覆的留言');
    end if;
    v_parent_id := coalesce(v_parent.parent_id, v_parent.id);
  end if;

  perform app.rate_limit(v_me, 'add_comment', 60, interval '1 hour');

  insert into public.post_comments (post_id, author_id, parent_id, body)
  values (p_post_id, v_me, v_parent_id, v_text)
  returning id into v_id;
  return app.comment_json(v_id);
end $$;

-- 留言作者或貼文作者可刪；連同回覆一起刪除（parent_id FK cascade）。
create or replace function public.api_delete_comment(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_row public.post_comments;
  v_post_author bigint;
begin
  select c.* into v_row from public.post_comments c where c.id = p_id;
  if not found then
    perform app.fail(404, 'not_found', '找不到此留言');
  end if;
  select p.author_id into v_post_author from public.posts p where p.id = v_row.post_id;
  if v_row.author_id <> v_me and v_post_author is distinct from v_me then
    perform app.fail(403, 'not_author', '只有留言作者或貼文作者可以刪除留言');
  end if;
  delete from public.post_comments c where c.id = p_id;
end $$;

-- ------------------------------------------------------------
-- 權限：app 內部函式一律收回 PUBLIC；public.api_* 只給 authenticated
-- ------------------------------------------------------------
revoke all on function app.post_check_subcategory(text, text) from public, anon, authenticated;
revoke all on function app.post_headcount(text, jsonb) from public, anon, authenticated;
revoke all on function app.post_time_slots(jsonb) from public, anon, authenticated;
revoke all on function app.post_opt_text(jsonb, text, int) from public, anon, authenticated;
revoke all on function app.require_post(bigint, boolean) from public, anon, authenticated;
revoke all on function app.post_summary(bigint, bigint) from public, anon, authenticated;
revoke all on function app.post_detail(bigint, bigint) from public, anon, authenticated;
revoke all on function app.comment_json(bigint, jsonb) from public, anon, authenticated;
revoke all on function app.post_comment_tree(bigint) from public, anon, authenticated;
revoke all on function app.post_like_out(bigint, bigint) from public, anon, authenticated;

revoke all on function public.api_list_posts(jsonb) from public, anon;
revoke all on function public.api_get_post(bigint) from public, anon;
revoke all on function public.api_create_post(jsonb) from public, anon;
revoke all on function public.api_update_post(bigint, jsonb) from public, anon;
revoke all on function public.api_update_post_status(bigint, jsonb) from public, anon;
revoke all on function public.api_delete_post(bigint) from public, anon;
revoke all on function public.api_like_post(bigint) from public, anon;
revoke all on function public.api_unlike_post(bigint) from public, anon;
revoke all on function public.api_save_post(bigint) from public, anon;
revoke all on function public.api_unsave_post(bigint) from public, anon;
revoke all on function public.api_list_comments(bigint) from public, anon;
revoke all on function public.api_add_comment(bigint, jsonb) from public, anon;
revoke all on function public.api_delete_comment(bigint) from public, anon;
revoke all on function public.api_list_saved_posts() from public, anon;

grant execute on function public.api_list_posts(jsonb) to authenticated;
grant execute on function public.api_get_post(bigint) to authenticated;
grant execute on function public.api_create_post(jsonb) to authenticated;
grant execute on function public.api_update_post(bigint, jsonb) to authenticated;
grant execute on function public.api_update_post_status(bigint, jsonb) to authenticated;
grant execute on function public.api_delete_post(bigint) to authenticated;
grant execute on function public.api_like_post(bigint) to authenticated;
grant execute on function public.api_unlike_post(bigint) to authenticated;
grant execute on function public.api_save_post(bigint) to authenticated;
grant execute on function public.api_unsave_post(bigint) to authenticated;
grant execute on function public.api_list_comments(bigint) to authenticated;
grant execute on function public.api_add_comment(bigint, jsonb) to authenticated;
grant execute on function public.api_delete_comment(bigint) to authenticated;
grant execute on function public.api_list_saved_posts() to authenticated;
