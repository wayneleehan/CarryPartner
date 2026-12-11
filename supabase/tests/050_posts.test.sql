-- T6：posts（14 支 RPC＋app.post_summary）
-- 不依賴 seed；fixture 的 username 一律以 t_ 開頭。行為對照 mock/handlers/posts.ts。
begin;
select plan(267);

delete from app.dev_flags;
delete from public.posts;

select tests.create_user('t_alice');
select tests.create_user('t_bob');
select tests.create_user('t_carol');
select tests.create_user('t_dave');
select tests.create_user('t_erin');

-- 測試用 helper（隨 rollback 消失）：預設的合法貼文 body，可用 p 覆寫欄位；以標題／內文取回 id。
create function tests.t6_body(p jsonb default '{}'::jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'category', 'course', 'subcategory', '課程問題', 'title', 'T', 'body', 'B',
    'tags', '[]'::jsonb, 'mode', 'any', 'time_slots', '[]'::jsonb) || p
$$;
create function tests.t6_post(p_title text) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.posts where title = p_title
$$;
create function tests.t6_comment(p_body text) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.post_comments where body = p_body
$$;
-- 以 postgres 身分數行數（authenticated 對表零權限）。
create function tests.t6_count(p_sql text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare n bigint;
begin execute p_sql into n; return n; end $$;
grant execute on function tests.t6_body(jsonb), tests.t6_post(text), tests.t6_comment(text), tests.t6_count(text) to anon, authenticated;

-- ============================================================
-- 1. 函式簽章與權限
-- ============================================================
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'api_list_posts','api_get_post','api_create_post','api_update_post','api_update_post_status',
      'api_delete_post','api_like_post','api_unlike_post','api_save_post','api_unsave_post',
      'api_list_comments','api_add_comment','api_delete_comment','api_list_saved_posts')),
  14, '14 支 api_* 都存在');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'api_list_posts','api_get_post','api_create_post','api_update_post','api_update_post_status',
      'api_delete_post','api_like_post','api_unlike_post','api_save_post','api_unsave_post',
      'api_list_comments','api_add_comment','api_delete_comment','api_list_saved_posts')
      and p.prosecdef and p.proconfig @> array['search_path=""']
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')),
  14, '14 支都是 security definer、search_path 為空、只有 authenticated 可執行');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname in ('post_summary','post_detail','comment_json','post_comment_tree','post_check_subcategory','post_time_slots')
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  0, 'app.post_summary 等內部函式不開放給 anon／authenticated');

select tests.logout();
select is(tests.api_error('select public.api_list_posts(''{}''::jsonb)'), '401:unauthorized', '沒有 JWT → 401');
select tests.login_anon();
select ok(tests.api_error('select public.api_list_posts(''{}''::jsonb)') like '42501:%', 'anon 不能 execute api_list_posts');
select tests.logout();

-- ============================================================
-- 2. 建立貼文
-- ============================================================
select tests.login_as(tests.pid('t_alice'));

select is(tests.api_error($$select public.api_get_post(999999)$$), '404:post_not_found', 'get 不存在 → 404 post_not_found');

select lives_ok(
  $$select public.api_create_post(tests.t6_body('{"title":"  P1 課程  ","body":"  內文 Python 筆記  ","need_type":"找筆記","time_slots":["weekday_day","flexible"],
     "image_url":"https://abc.supabase.co/storage/v1/object/public/images/u1/a.png",
     "tags":[{"category":"course","name":"微積分"},{"category":"skill","name":"Python"},{"category":"skill","name":"  python "},{"category":"course","name":"微積分"}]}'))$$,
  'create 課程貼文');

select is(
  tests.keys(public.api_get_post(tests.t6_post('P1 課程'))),
  tests.sorted(array['id','author','category','subcategory','title','excerpt','need_type','mode','time_slots','headcount',
    'recruit_status','image_url','tags','like_count','comment_count','liked_by_me','saved_by_me','created_at','body','updated_at']),
  'PostDetail 的 key 集合 = types.ts（20 個）');
select is(public.api_get_post(tests.t6_post('P1 課程')) ->> 'title', 'P1 課程', 'title strip');
select is(public.api_get_post(tests.t6_post('P1 課程')) ->> 'body', '內文 Python 筆記', 'body strip');
select is(public.api_get_post(tests.t6_post('P1 課程')) ->> 'recruit_status', null, '非 recruit：recruit_status = null');
select is(public.api_get_post(tests.t6_post('P1 課程')) -> 'headcount', 'null'::jsonb, '非 recruit：headcount = null');
select is(public.api_get_post(tests.t6_post('P1 課程')) ->> 'need_type', '找筆記', 'need_type');
select is(public.api_get_post(tests.t6_post('P1 課程')) -> 'time_slots', '["weekday_day","flexible"]'::jsonb, 'time_slots 保留順序');
select is(public.api_get_post(tests.t6_post('P1 課程')) ->> 'image_url', 'https://abc.supabase.co/storage/v1/object/public/images/u1/a.png', 'image_url');
select is(tests.tag_names(public.api_get_post(tests.t6_post('P1 課程')) -> 'tags'), array['微積分','Python'], '標籤去重（不分大小寫）並依 tag id 遞增');
select is(
  tests.keys((public.api_get_post(tests.t6_post('P1 課程')) -> 'tags') -> 0), tests.sorted(array['id','name','category']), 'TagRef key 集合');
select is(
  tests.keys(public.api_get_post(tests.t6_post('P1 課程')) -> 'author'),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade']), 'author = UserSummary');
select is((public.api_get_post(tests.t6_post('P1 課程')) -> 'author' ->> 'id')::bigint, tests.pid('t_alice'), 'author 是建立者');
select is(
  public.api_get_post(tests.t6_post('P1 課程')) - 'id' - 'created_at' - 'updated_at' - 'tags' - 'author',
  '{"category":"course","subcategory":"課程問題","title":"P1 課程","excerpt":"內文 Python 筆記","need_type":"找筆記","mode":"any",
    "time_slots":["weekday_day","flexible"],"headcount":null,"recruit_status":null,"image_url":"https://abc.supabase.co/storage/v1/object/public/images/u1/a.png",
    "like_count":0,"comment_count":0,"liked_by_me":false,"saved_by_me":false,"body":"內文 Python 筆記"}'::jsonb,
  'PostDetail 內容完整');
select ok(public.api_get_post(tests.t6_post('P1 課程')) ->> 'created_at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$', 'created_at 格式 YYYY-MM-DDTHH:MM:SS');
select is(
  (select count(*)::bigint from (select public.api_create_post(tests.t6_body('{"title":"P1b"}')) a) x), 1::bigint, 'create 回傳一筆');
select is(public.api_get_post(tests.t6_post('P1b')) -> 'tags', '[]'::jsonb, '沒給標籤 → []');

-- recruit
select lives_ok(
  $$select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"尋找專案組員","title":"P2 招募","headcount":4,"mode":"online",
     "tags":[{"category":"interest","name":"攝影"}]}'))$$,
  'create recruit 貼文');
select is(public.api_get_post(tests.t6_post('P2 招募')) ->> 'recruit_status', 'open', 'recruit → recruit_status = open');
select is((public.api_get_post(tests.t6_post('P2 招募')) ->> 'headcount')::int, 4, 'recruit headcount');
select lives_ok(
  $$select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"找讀書夥伴","title":"P2b 招募無人數"}'))$$,
  'recruit 可不給 headcount');
select is(public.api_get_post(tests.t6_post('P2b 招募無人數')) -> 'headcount', 'null'::jsonb, 'recruit 未給 headcount → null');
select lives_ok(
  $$select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"找讀書夥伴","title":"P2c","headcount":50}'))$$, 'headcount 上限 50 可');
select lives_ok(
  $$select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"找讀書夥伴","title":"P2d","headcount":1}'))$$, 'headcount 下限 1 可');

-- 錯誤分支（順序：mode → 分類／子分類 → title → body → headcount → tags）
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"mode":"hybrid"}'))$$), '422:validation_error', 'mode 不合法 → 422 validation_error');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"category":"sports"}'))$$), '422:validation_error', 'category 不存在 → 422 validation_error');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"subcategory":"攝影交流"}'))$$), '422:invalid_subcategory', '子分類不屬於此分類 → invalid_subcategory');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"課程問題"}'))$$), '422:invalid_subcategory', 'recruit 用課程子分類 → invalid_subcategory');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"title":"   "}'))$$), '422:validation_error', 'title 空白 → 422');
select is(tests.api_error($$select public.api_create_post(tests.t6_body(jsonb_build_object('title', repeat('字', 101)))) $$), '422:validation_error', 'title 101 字 → 422');
select is(tests.api_error($$select public.api_create_post(tests.t6_body(jsonb_build_object('title', repeat('字', 100), 'body', 'x')))$$), 'ok', 'title 100 字可');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"body":""}'))$$), '422:validation_error', 'body 空 → 422');
select is(tests.api_error($$select public.api_create_post(tests.t6_body(jsonb_build_object('body', repeat('x', 5001)))) $$), '422:validation_error', 'body 5001 字 → 422');
select is(tests.api_error($$select public.api_create_post(tests.t6_body(jsonb_build_object('title','P-b5000','body', repeat('x', 5000)))) $$), 'ok', 'body 5000 字可');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"headcount":3}'))$$), '422:headcount_not_allowed', '非 recruit 給 headcount → headcount_not_allowed');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"headcount":null,"title":"P-hn"}'))$$), 'ok', '非 recruit headcount=null 可');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"找讀書夥伴","headcount":0}'))$$), '422:validation_error', 'headcount 0 → 422');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"找讀書夥伴","headcount":51}'))$$), '422:validation_error', 'headcount 51 → 422');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"找讀書夥伴","headcount":2.5}'))$$), '422:validation_error', 'headcount 2.5 → 422');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"找讀書夥伴","headcount":"3"}'))$$), '422:validation_error', 'headcount 字串 → 422');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"tags":[{"category":"trait","name":"外向"}]}'))$$), '422:invalid_tag_category', '貼文標籤不允許 trait → invalid_tag_category');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"tags":[{"category":"need","name":"x"}]}'))$$), '422:invalid_tag_category', '貼文標籤不允許 need');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"tags":[{"category":"skill","name":" "}]}'))$$), '422:invalid_tag_name', '標籤名稱空白 → invalid_tag_name');
select is(tests.api_error($$select public.api_create_post(tests.t6_body(jsonb_build_object('tags', jsonb_build_array(jsonb_build_object('category','skill','name',repeat('a',41))))))$$), '422:invalid_tag_name', '標籤名稱 41 字 → invalid_tag_name');
select is(
  tests.api_error($$select public.api_create_post(tests.t6_body(jsonb_build_object('tags', (select jsonb_agg(jsonb_build_object('category','skill','name','s'||g)) from generate_series(1,11) g)))) $$),
  '422:too_many_tags', '標籤 11 個 → too_many_tags');
select is(
  tests.api_error($$select public.api_create_post(tests.t6_body(jsonb_build_object('title','P-10tags','tags', (select jsonb_agg(jsonb_build_object('category','skill','name','s'||g)) from generate_series(1,10) g)))) $$),
  'ok', '標籤 10 個可');
select is(
  tests.api_error($$select public.api_create_post(tests.t6_body(jsonb_build_object('title','P-dup','tags', (select jsonb_agg(jsonb_build_object('category','skill','name','S1')) from generate_series(1,12) g)))) $$),
  'ok', '12 個重複標籤去重後只有 1 個 → 不超過上限');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"time_slots":["anytime"]}'))$$), '422:validation_error', 'time_slots 值不合法 → 422');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"time_slots":"flexible"}'))$$), '422:validation_error', 'time_slots 不是陣列 → 422');
-- 驗證失敗不留下半個貼文或標籤
select is(tests.t6_count($$select count(*) from public.posts where title = 'T'$$), 0::bigint, '驗證失敗不建立貼文');
select is(tests.t6_count($$select count(*) from public.tags where name = '外向'$$), 0::bigint, '驗證失敗不建立標籤');

-- excerpt：去換行後前 120 字，超過加「…」
select lives_ok(
  $$select public.api_create_post(tests.t6_body(jsonb_build_object('title','P-ex1','body', repeat('字', 121))))$$, 'create 121 字');
select is(public.api_get_post(tests.t6_post('P-ex1')) ->> 'excerpt', repeat('字', 120) || '…', 'excerpt 121 字 → 120 字＋…');
select lives_ok(
  $$select public.api_create_post(tests.t6_body(jsonb_build_object('title','P-ex2','body', repeat('字', 120))))$$, 'create 120 字');
select is(public.api_get_post(tests.t6_post('P-ex2')) ->> 'excerpt', repeat('字', 120), 'excerpt 120 字 → 不加…');
select lives_ok(
  $$select public.api_create_post(tests.t6_body(jsonb_build_object('title','P-ex3','body', E'a\nb\r\nc\n\nd')))$$, 'create 含換行');
select is(public.api_get_post(tests.t6_post('P-ex3')) ->> 'excerpt', 'abcd', 'excerpt 去除換行');
select is(public.api_get_post(tests.t6_post('P-ex3')) ->> 'body', E'a\nb\r\nc\n\nd', 'body 保留換行');
select lives_ok(
  $$select public.api_create_post(tests.t6_body(jsonb_build_object('title','P-ex4','body', repeat(E'😀', 121))))$$, 'create 121 個 emoji');
select is(public.api_get_post(tests.t6_post('P-ex4')) ->> 'excerpt', repeat(E'😀', 120) || '…', 'excerpt 以 code point 計');

-- ============================================================
-- 3. 更新貼文
-- ============================================================
select is(tests.api_error($$select public.api_update_post(999999, '{"title":"x"}')$$), '404:post_not_found', 'update 不存在 → 404');
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error(format('select public.api_update_post(%s, ''{"title":"x"}'')', tests.t6_post('P1 課程'))), '403:not_author', 'update 非作者 → 403 not_author');
select is(tests.api_error(format('select public.api_update_post(%s, ''{}'')', tests.t6_post('P2 招募'))), '403:not_author', 'update 空 body 非作者 → 403');
select tests.login_as(tests.pid('t_alice'));

-- 部分更新：只改 title，其他不動
select lives_ok(format('select public.api_update_post(%s, ''{"title":" P1 新標題 "}'')', tests.t6_post('P1 課程')), 'update 只改 title');
select is(public.api_get_post(tests.t6_post('P1 新標題')) ->> 'title', 'P1 新標題', 'title 已更新（strip）');
select is(tests.tag_names(public.api_get_post(tests.t6_post('P1 新標題')) -> 'tags'), array['微積分','Python'], '沒給 tags → 標籤不變');
select is(public.api_get_post(tests.t6_post('P1 新標題')) ->> 'need_type', '找筆記', '沒給 need_type → 不變');
select is(public.api_get_post(tests.t6_post('P1 新標題')) -> 'time_slots', '["weekday_day","flexible"]'::jsonb, '沒給 time_slots → 不變');
select is(public.api_get_post(tests.t6_post('P1 新標題')) ->> 'image_url', 'https://abc.supabase.co/storage/v1/object/public/images/u1/a.png', '沒給 image_url → 不變');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"image_url":"javascript:alert(1)"}'')', tests.t6_post('P1 新標題'))), '422:validation_error', 'update_post：image_url 不接受 javascript: → 422');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"image_url":"http://img.example.test/a.png"}'')', tests.t6_post('P1 新標題'))), '422:validation_error', 'update_post：image_url 不接受 http: → 422');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"image_url":"//evil.test/a.png"}'')', tests.t6_post('P1 新標題'))), '422:validation_error', 'update_post：image_url 不接受 protocol-relative → 422');
select is(tests.api_error(format('select public.api_create_post(%L::jsonb)', tests.t6_body('{"title":"P1bad","image_url":"data:image/png;base64,AAAA"}'))), '422:validation_error', 'create_post：image_url 不接受 data: → 422');
select is(public.api_update_post(tests.t6_post('P1 新標題'), '{"image_url":"/demo/posts/a.png"}') ->> 'image_url', '/demo/posts/a.png', 'update_post：image_url 接受 /demo/ 路徑');
select is(public.api_update_post(tests.t6_post('P1 新標題'), '{"image_url":""}') ->> 'image_url', '', 'update_post：image_url 接受空字串');
select lives_ok(
  format('select public.api_update_post(%s, ''{"need_type":null,"image_url":null,"time_slots":["weekend_day"],"tags":[{"category":"interest","name":"攝影"}]}'')', tests.t6_post('P1 新標題')),
  'update need_type／image_url 設 null、time_slots、tags');
select is(public.api_get_post(tests.t6_post('P1 新標題')) -> 'need_type', 'null'::jsonb, 'need_type 設 null');
select is(public.api_get_post(tests.t6_post('P1 新標題')) -> 'image_url', 'null'::jsonb, 'image_url 設 null');
select is(public.api_get_post(tests.t6_post('P1 新標題')) -> 'time_slots', '["weekend_day"]'::jsonb, 'time_slots 取代');
select is(tests.tag_names(public.api_get_post(tests.t6_post('P1 新標題')) -> 'tags'), array['攝影'], 'tags 整組取代');
select lives_ok(format('select public.api_update_post(%s, ''{"tags":[]}'')', tests.t6_post('P1 新標題')), 'tags 給空陣列');
select is(public.api_get_post(tests.t6_post('P1 新標題')) -> 'tags', '[]'::jsonb, 'tags=[] → 全部移除');
select is(tests.t6_count($$select count(*) from public.tags where name = '攝影'$$), 1::bigint, '標籤不因貼文移除而刪除，也不重複建立');

-- 錯誤分支（檢查順序：404 → 403 → mode → 子分類 → title → body → headcount → tags）
select is(tests.api_error(format('select public.api_update_post(%s, ''{"mode":"x"}'')', tests.t6_post('P1 新標題'))), '422:validation_error', 'update mode 不合法 → 422');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"subcategory":"攝影交流"}'')', tests.t6_post('P1 新標題'))), '422:invalid_subcategory', 'update 子分類不屬於此分類');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"category":"interest"}'')', tests.t6_post('P1 新標題'))), '422:invalid_subcategory', '只改分類、沿用舊子分類 → invalid_subcategory');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"category":"nope"}'')', tests.t6_post('P1 新標題'))), '422:validation_error', 'update 分類不存在 → 422');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"title":""}'')', tests.t6_post('P1 新標題'))), '422:validation_error', 'update title 空 → 422');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"body":" "}'')', tests.t6_post('P1 新標題'))), '422:validation_error', 'update body 空 → 422');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"headcount":3}'')', tests.t6_post('P1 新標題'))), '422:headcount_not_allowed', 'update 非 recruit 給 headcount');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"tags":[{"category":"trait","name":"x"}]}'')', tests.t6_post('P1 新標題'))), '422:invalid_tag_category', 'update invalid_tag_category');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"time_slots":["x"]}'')', tests.t6_post('P1 新標題'))), '422:validation_error', 'update time_slots 不合法 → 422');
select is(public.api_get_post(tests.t6_post('P1 新標題')) ->> 'title', 'P1 新標題', '驗證失敗不改動貼文');

-- 分類連動
select lives_ok(
  format('select public.api_update_post(%s, ''{"category":"recruit","subcategory":"找活動夥伴"}'')', tests.t6_post('P1 新標題')), '課程 → recruit');
select is(public.api_get_post(tests.t6_post('P1 新標題')) ->> 'recruit_status', 'open', '進入 recruit → recruit_status = open');
select is(public.api_get_post(tests.t6_post('P1 新標題')) -> 'headcount', 'null'::jsonb, '進入 recruit 未給 headcount → null');
select lives_ok(format('select public.api_update_post(%s, ''{"headcount":6}'')', tests.t6_post('P1 新標題')), 'recruit 設 headcount');
select is((public.api_get_post(tests.t6_post('P1 新標題')) ->> 'headcount')::int, 6, 'headcount = 6');
select lives_ok(format('select public.api_update_post_status(%s, ''{"recruit_status":"closed"}'')', tests.t6_post('P1 新標題')), '狀態改 closed');
select lives_ok(format('select public.api_update_post(%s, ''{"title":"P1 改字"}'')', tests.t6_post('P1 新標題')), 'recruit 內改標題');
select is(public.api_get_post(tests.t6_post('P1 改字')) ->> 'recruit_status', 'closed', 'recruit 內更新沿用 recruit_status');
select is((public.api_get_post(tests.t6_post('P1 改字')) ->> 'headcount')::int, 6, 'recruit 內更新沿用 headcount');
select lives_ok(format('select public.api_update_post(%s, ''{"headcount":null}'')', tests.t6_post('P1 改字')), 'recruit headcount 明確設 null');
select is(public.api_get_post(tests.t6_post('P1 改字')) -> 'headcount', 'null'::jsonb, 'headcount → null');
select lives_ok(format('select public.api_update_post(%s, ''{"headcount":9}'')', tests.t6_post('P1 改字')), 'headcount 再設 9');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"category":"course","subcategory":"課程問題","headcount":3}'')', tests.t6_post('P1 改字'))), '422:headcount_not_allowed', '改離 recruit 同時給 headcount → 422');
select lives_ok(format('select public.api_update_post(%s, ''{"category":"course","subcategory":"課程問題"}'')', tests.t6_post('P1 改字')), 'recruit → 課程');
select is(public.api_get_post(tests.t6_post('P1 改字')) -> 'recruit_status', 'null'::jsonb, '離開 recruit → recruit_status = null');
select is(public.api_get_post(tests.t6_post('P1 改字')) -> 'headcount', 'null'::jsonb, '離開 recruit → headcount = null');
select ok(
  (public.api_get_post(tests.t6_post('P1 改字')) ->> 'updated_at') >= (public.api_get_post(tests.t6_post('P1 改字')) ->> 'created_at'), 'updated_at ≥ created_at');
-- 重新回到 recruit：狀態重設為 open（不沿用舊值）
select lives_ok(format('select public.api_update_post(%s, ''{"category":"recruit","subcategory":"找讀書夥伴"}'')', tests.t6_post('P1 改字')), '課程 → recruit 再次');
select is(public.api_get_post(tests.t6_post('P1 改字')) ->> 'recruit_status', 'open', '再進入 recruit → open');
select lives_ok(format('select public.api_update_post(%s, ''{"category":"course","subcategory":"課程問題"}'')', tests.t6_post('P1 改字')), '還原為課程');

-- ============================================================
-- 4. 招募狀態
-- ============================================================
select is(tests.api_error($$select public.api_update_post_status(999999, '{"recruit_status":"full"}')$$), '404:post_not_found', 'status 不存在 → 404');
select is(tests.api_error(format('select public.api_update_post_status(%s, ''{"recruit_status":"full"}'')', tests.t6_post('P1 改字'))), '400:not_recruit_post', '非 recruit → 400 not_recruit_post');
select is(tests.api_error(format('select public.api_update_post_status(%s, ''{"recruit_status":"maybe"}'')', tests.t6_post('P2 招募'))), '422:validation_error', 'recruit_status 不合法 → 422');
select is(tests.api_error(format('select public.api_update_post_status(%s, ''{}'')', tests.t6_post('P2 招募'))), '422:validation_error', '沒給 recruit_status → 422');
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error(format('select public.api_update_post_status(%s, ''{"recruit_status":"full"}'')', tests.t6_post('P2 招募'))), '403:not_author', 'status 非作者 → 403（先於 not_recruit_post）');
select is(tests.api_error(format('select public.api_update_post_status(%s, ''{"recruit_status":"full"}'')', tests.t6_post('P1 改字'))), '403:not_author', '非作者且非 recruit → 403 not_author');
select tests.login_as(tests.pid('t_alice'));
select is(public.api_update_post_status(tests.t6_post('P2 招募'), '{"recruit_status":"full"}') ->> 'recruit_status', 'full', 'status → full，回傳 PostDetail');
select is(tests.keys(public.api_update_post_status(tests.t6_post('P2 招募'), '{"recruit_status":"closed"}')) @> array['body'], true, 'status 回傳含 body（PostDetail）');
select is(public.api_get_post(tests.t6_post('P2 招募')) ->> 'recruit_status', 'closed', 'status 已寫入');

-- ============================================================
-- 5. 按讚、收藏（冪等）
-- ============================================================
select is(tests.api_error($$select public.api_like_post(999999)$$), '404:post_not_found', 'like 不存在 → 404');
select is(tests.api_error($$select public.api_unlike_post(999999)$$), '404:post_not_found', 'unlike 不存在 → 404');
select is(tests.api_error($$select public.api_save_post(999999)$$), '404:post_not_found', 'save 不存在 → 404');
select is(tests.api_error($$select public.api_unsave_post(999999)$$), '404:post_not_found', 'unsave 不存在 → 404');
select is(public.api_like_post(tests.t6_post('P2 招募')), '{"like_count":1,"liked_by_me":true}'::jsonb, 'like');
select is(public.api_like_post(tests.t6_post('P2 招募')), '{"like_count":1,"liked_by_me":true}'::jsonb, 'like 冪等');
select tests.login_as(tests.pid('t_bob'));
select is(public.api_get_post(tests.t6_post('P2 招募')) ->> 'liked_by_me', 'false', '別人看 liked_by_me = false');
select is(public.api_like_post(tests.t6_post('P2 招募')), '{"like_count":2,"liked_by_me":true}'::jsonb, '第二人 like → 2');
select is(public.api_unlike_post(tests.t6_post('P2 招募')), '{"like_count":1,"liked_by_me":false}'::jsonb, 'unlike');
select is(public.api_unlike_post(tests.t6_post('P2 招募')), '{"like_count":1,"liked_by_me":false}'::jsonb, 'unlike 冪等');
select is(public.api_save_post(tests.t6_post('P2 招募')), '{"saved":true}'::jsonb, 'save');
select is(public.api_save_post(tests.t6_post('P2 招募')), '{"saved":true}'::jsonb, 'save 冪等');
select is(public.api_get_post(tests.t6_post('P2 招募')) ->> 'saved_by_me', 'true', 'saved_by_me');
select is(tests.t6_count($$select count(*) from public.saved_posts$$), 1::bigint, '重複 save 只有一列');
select tests.login_as(tests.pid('t_alice'));
select is(public.api_get_post(tests.t6_post('P2 招募')) ->> 'saved_by_me', 'false', '作者沒收藏 → saved_by_me = false');
select is((public.api_get_post(tests.t6_post('P2 招募')) ->> 'like_count')::int, 1, 'like_count 正確');

-- 收藏清單：收藏時間新→舊，同時間 post_id 大者在前
select tests.login_as(tests.pid('t_carol'));
select public.api_save_post(tests.t6_post('P2 招募'));
select public.api_save_post(tests.t6_post('P-ex1'));
select public.api_save_post(tests.t6_post('P-ex2'));
select tests.logout();
update public.saved_posts set created_at = '2026-01-03 10:00:00' where user_id = tests.pid('t_carol') and post_id = tests.t6_post('P-ex1');
update public.saved_posts set created_at = '2026-01-02 10:00:00' where user_id = tests.pid('t_carol') and post_id = tests.t6_post('P2 招募');
update public.saved_posts set created_at = '2026-01-02 10:00:00' where user_id = tests.pid('t_carol') and post_id = tests.t6_post('P-ex2');
select tests.login_as(tests.pid('t_carol'));
select is(
  (select array_agg(e ->> 'title' order by o) from jsonb_array_elements(public.api_list_saved_posts()) with ordinality t(e, o)),
  array['P-ex1', 'P-ex2', 'P2 招募'], 'saved-posts：收藏時間新→舊，同時間 post_id 大者在前');
select is(tests.keys(public.api_list_saved_posts() -> 0),
  tests.sorted(array['id','author','category','subcategory','title','excerpt','need_type','mode','time_slots','headcount',
    'recruit_status','image_url','tags','like_count','comment_count','liked_by_me','saved_by_me','created_at']),
  'PostSummary 的 key 集合 = types.ts（18 個）');
select is((public.api_list_saved_posts() -> 0 ->> 'saved_by_me'), 'true', '收藏清單 saved_by_me = true');
select tests.login_as(tests.pid('t_dave'));
select is(public.api_list_saved_posts(), '[]'::jsonb, '沒收藏 → []');
select is(public.api_unsave_post(tests.t6_post('P2 招募')), '{"saved":false}'::jsonb, 'unsave（沒收藏過）冪等');
select tests.login_as(tests.pid('t_carol'));
select is(public.api_unsave_post(tests.t6_post('P-ex1')), '{"saved":false}'::jsonb, 'unsave');
select is(jsonb_array_length(public.api_list_saved_posts()), 2, 'unsave 後清單少一筆');

-- ============================================================
-- 6. 留言
-- ============================================================
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error($$select public.api_list_comments(999999)$$), '404:post_not_found', 'list comments 不存在 → 404');
select is(tests.api_error($$select public.api_add_comment(999999, '{"body":"x"}')$$), '404:post_not_found', 'add comment 不存在 → 404');
select is(public.api_list_comments(tests.t6_post('P2 招募')), '[]'::jsonb, '沒有留言 → []');
select is(tests.api_error(format('select public.api_add_comment(%s, ''{"body":"   "}'')', tests.t6_post('P2 招募'))), '422:validation_error', '留言空白 → 422');
select is(tests.api_error(format('select public.api_add_comment(%s, %L::jsonb)', tests.t6_post('P2 招募'), jsonb_build_object('body', repeat('x', 1001)))), '422:validation_error', '留言 1001 字 → 422');
select is(tests.api_error(format('select public.api_add_comment(%s, %L::jsonb)', tests.t6_post('P2 招募'), jsonb_build_object('body', repeat('x', 1000)))), 'ok', '留言 1000 字可');
select is(tests.api_error(format('select public.api_add_comment(%s, ''{"body":"x","parent_id":999999}'')', tests.t6_post('P2 招募'))), '404:not_found', 'parent 不存在 → 404 not_found');
select is(tests.api_error(format('select public.api_add_comment(%s, ''{"body":"x","parent_id":"a"}'')', tests.t6_post('P2 招募'))), '422:validation_error', 'parent_id 非數字 → 422');
select is(tests.api_error(format('select public.api_add_comment(%s, ''{"body":"x","parent_id":99999999999999999999}'')', tests.t6_post('P2 招募'))), '422:validation_error', 'parent_id 超出 bigint 範圍 → 422（非 500）');
select is(tests.api_error(format('select public.api_add_comment(%s, ''{"body":"x","parent_id":-5}'')', tests.t6_post('P2 招募'))), '422:validation_error', 'parent_id 負數 → 422');

select lives_ok(format('select public.api_add_comment(%s, ''{"body":"c-top-1"}'')', tests.t6_post('P2 招募')), 'bob 留言 c-top-1');
select is(
  tests.keys(public.api_add_comment(tests.t6_post('P2 招募'), '{"body":"c-top-2","parent_id":null}')),
  tests.sorted(array['id','post_id','author','parent_id','body','created_at','replies']), 'Comment 的 key 集合 = types.ts');
select is(public.api_add_comment(tests.t6_post('P2 招募'), '{"body":"  c-top-3  "}') ->> 'body', 'c-top-3', '留言 strip');
select is(public.api_add_comment(tests.t6_post('P2 招募'), '{"body":"c-top-4"}') -> 'replies', '[]'::jsonb, '新留言 replies = []');
select is(public.api_add_comment(tests.t6_post('P2 招募'), '{"body":"c-top-5"}') -> 'parent_id', 'null'::jsonb, '頂層 parent_id = null');
select tests.login_as(tests.pid('t_carol'));
select lives_ok(format('select public.api_add_comment(%s, %L::jsonb)', tests.t6_post('P2 招募'), jsonb_build_object('body', 'c-reply-1', 'parent_id', tests.t6_comment('c-top-1'))), 'carol 回覆 c-top-1');
select tests.login_as(tests.pid('t_dave'));
select lives_ok(format('select public.api_add_comment(%s, %L::jsonb)', tests.t6_post('P2 招募'), jsonb_build_object('body', 'c-reply-2', 'parent_id', tests.t6_comment('c-reply-1'))), 'dave 回覆「回覆」');
select is(
  (select (c ->> 'parent_id')::bigint from (select r as c from jsonb_array_elements(public.api_list_comments(tests.t6_post('P2 招募'))) e, jsonb_array_elements(e -> 'replies') r where r ->> 'body' = 'c-reply-2') x),
  tests.t6_comment('c-top-1'), '回覆的回覆 → 改掛到頂層留言');
select is(tests.api_error(format('select public.api_add_comment(%s, %L::jsonb)', tests.t6_post('P-ex1'), jsonb_build_object('body', 'x', 'parent_id', tests.t6_comment('c-top-1')))), '404:not_found', 'parent 屬於別的貼文 → 404 not_found');

-- 排序：同時間依 id；用 created_at 驗證舊→新
select tests.logout();
update public.post_comments set created_at = '2026-01-01 10:00:00' where body = 'c-top-3';
update public.post_comments set created_at = '2026-01-01 11:00:00' where body = 'c-top-1';
update public.post_comments set created_at = '2026-01-01 12:00:00' where body = 'c-top-2';
update public.post_comments set created_at = '2026-01-01 13:00:00' where body in ('c-top-4', 'c-top-5');
update public.post_comments set created_at = '2026-01-01 15:00:00' where body = 'c-reply-1';
update public.post_comments set created_at = '2026-01-01 14:00:00' where body = 'c-reply-2';
update public.post_comments set created_at = '2026-01-01 09:00:00' where char_length(body) = 1000;
select tests.login_as(tests.pid('t_dave'));
select is(
  (select array_agg(left(e ->> 'body', 6) order by o) from jsonb_array_elements(public.api_list_comments(tests.t6_post('P2 招募'))) with ordinality t(e, o)),
  array['xxxxxx','c-top-','c-top-','c-top-','c-top-','c-top-'], '頂層留言依時間舊→新（共 6 筆）');
select is(
  (select array_agg(e ->> 'body' order by o) from jsonb_array_elements(public.api_list_comments(tests.t6_post('P2 招募'))) with ordinality t(e, o) where char_length(e ->> 'body') < 10),
  array['c-top-3','c-top-1','c-top-2','c-top-4','c-top-5'], '頂層順序：c-top-3、1、2、（4、5 同時間依 id）');
select is(
  (select array_agg(r ->> 'body' order by o) from jsonb_array_elements(public.api_list_comments(tests.t6_post('P2 招募'))) e,
     jsonb_array_elements(e -> 'replies') with ordinality t(r, o) where e ->> 'body' = 'c-top-1'),
  array['c-reply-2', 'c-reply-1'], 'replies 依時間舊→新');
select is(
  tests.keys((public.api_list_comments(tests.t6_post('P2 招募')) -> 2) -> 'replies' -> 0),
  tests.sorted(array['id','post_id','author','parent_id','body','created_at','replies']), '回覆也是完整 Comment');
select is(
  (select jsonb_array_length(e -> 'replies') from jsonb_array_elements(public.api_list_comments(tests.t6_post('P2 招募'))) e where e ->> 'body' = 'c-top-1'), 2, 'c-top-1 有 2 則回覆');
select is(
  (select r -> 'replies' from jsonb_array_elements(public.api_list_comments(tests.t6_post('P2 招募'))) e, jsonb_array_elements(e -> 'replies') r where r ->> 'body' = 'c-reply-1'),
  '[]'::jsonb, '回覆的 replies = []');
select is((public.api_get_post(tests.t6_post('P2 招募')) ->> 'comment_count')::int, 8, 'comment_count 含回覆（8 則）');

-- 刪除留言
select is(tests.api_error($$select public.api_delete_comment(999999)$$), '404:not_found', 'delete comment 不存在 → 404 not_found');
select is(tests.api_error(format('select public.api_delete_comment(%s)', tests.t6_comment('c-top-2'))), '403:not_author', '非留言作者且非貼文作者 → 403 not_author');
select tests.login_as(tests.pid('t_carol'));
select is(tests.api_error(format('select public.api_delete_comment(%s)', tests.t6_comment('c-reply-2'))), '403:not_author', 'carol 刪 dave 的回覆 → 403');
select is(tests.api_error(format('select public.api_delete_comment(%s)', tests.t6_comment('c-reply-1'))), 'ok', '留言作者可刪自己的留言');
select is(tests.t6_count($$select count(*) from public.post_comments where body = 'c-reply-1'$$), 0::bigint, 'c-reply-1 已刪除');
select tests.login_as(tests.pid('t_alice'));
select is(tests.api_error(format('select public.api_delete_comment(%s)', tests.t6_comment('c-top-1'))), 'ok', '貼文作者可刪別人的留言');
select is(tests.t6_count($$select count(*) from public.post_comments where body in ('c-top-1','c-reply-2')$$), 0::bigint, '刪頂層留言連同回覆一起刪除');
select is((public.api_get_post(tests.t6_post('P2 招募')) ->> 'comment_count')::int, 5, 'comment_count 更新（5 則）');
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error(format('select public.api_delete_comment(%s)', tests.t6_comment('c-top-2'))), 'ok', 'bob 刪自己的留言');

-- ============================================================
-- 7. 列表、篩選、排序、分頁
-- ============================================================
-- 另建 bob 的貼文並固定時間，之後的斷言只看 t6_ 前綴的貼文。
select tests.login_as(tests.pid('t_bob'));
select public.api_create_post(tests.t6_body('{"category":"interest","subcategory":"攝影交流","title":"L1 Photo Walk","body":"街拍 Python 無關","mode":"offline","need_type":"找模特","tags":[{"category":"interest","name":"攝影"},{"category":"skill","name":"Lightroom"}]}'));
select public.api_create_post(tests.t6_body('{"category":"language","subcategory":"日文口說","title":"L2 日文","body":"一起練習","mode":"online","tags":[{"category":"language","name":"日文"}]}'));
select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"尋找專案組員","title":"L3 專案招募","body":"需要前端","mode":"any","headcount":3,"tags":[{"category":"skill","name":"Vue"}]}'));
select public.api_create_post(tests.t6_body('{"category":"recruit","subcategory":"找讀書夥伴","title":"L4 讀書","body":"每週三","mode":"offline","headcount":2}'));
select tests.logout();
-- 以 postgres 固定時間：L4 最新 … 其餘 P/ex 舊
update public.posts set created_at = '2026-02-01 08:00:00' where title not like 'L%';
update public.posts set created_at = '2026-03-01 08:00:00' where title = 'L1 Photo Walk';
update public.posts set created_at = '2026-03-02 08:00:00' where title = 'L2 日文';
update public.posts set created_at = '2026-03-03 08:00:00' where title = 'L3 專案招募';
update public.posts set created_at = '2026-03-04 08:00:00' where title = 'L4 讀書';
select tests.login_as(tests.pid('t_carol'));
select public.api_create_post(tests.t6_body('{"title":"L5 same time","body":"同時間","mode":"any"}'));
select tests.logout();
update public.posts set created_at = '2026-03-04 08:00:00' where title = 'L5 same time';
select tests.login_as(tests.pid('t_dave'));

select is(
  tests.keys(public.api_list_posts('{}')), tests.sorted(array['items','total','page','page_size']), 'Page 的 key 集合');
select is((public.api_list_posts('{}') ->> 'page')::int, 1, '預設 page = 1');
select is((public.api_list_posts('{}') ->> 'page_size')::int, 20, '預設 page_size = 20');
select is(
  (select array_agg(e ->> 'title' order by o) from jsonb_array_elements(public.api_list_posts('{"page_size":6}') -> 'items') with ordinality t(e, o)),
  array['L5 same time','L4 讀書','L3 專案招募','L2 日文','L1 Photo Walk','P-ex4'], '預設新→舊，同時間 id 大者在前');
select is(
  tests.keys(public.api_list_posts('{}') -> 'items' -> 0),
  tests.sorted(array['id','author','category','subcategory','title','excerpt','need_type','mode','time_slots','headcount',
    'recruit_status','image_url','tags','like_count','comment_count','liked_by_me','saved_by_me','created_at']), 'items 是 PostSummary');
select is(
  (select count(*)::int from jsonb_array_elements(public.api_list_posts('{"page_size":3}') -> 'items')), 3, 'page_size 3 → 3 筆');
select is(
  (select array_agg(e ->> 'title' order by o) from jsonb_array_elements(public.api_list_posts('{"page":2,"page_size":2}') -> 'items') with ordinality t(e, o)),
  array['L3 專案招募','L2 日文'], 'page 2');
select is((public.api_list_posts('{"page":2,"page_size":2}') ->> 'page')::int, 2, '回傳 page');
select is((public.api_list_posts('{"page_size":2}') ->> 'total')::int, (select count(*)::int from jsonb_array_elements(public.api_list_posts('{"page_size":50}') -> 'items')), 'total = 符合條件的全部筆數');
select is((public.api_list_posts('{"page_size":500}') ->> 'page_size')::int, 50, 'page_size 夾到 50');
select is((public.api_list_posts('{"page_size":0}') ->> 'page_size')::int, 1, 'page_size 夾到 1');
select is((public.api_list_posts('{"page":0}') ->> 'page')::int, 1, 'page 夾到 1');
select is(public.api_list_posts('{"page":99}') -> 'items', '[]'::jsonb, '超出頁數 → items = []');
select is((public.api_list_posts('{"page":99}') ->> 'total')::int, (public.api_list_posts('{}') ->> 'total')::int, '超出頁數 total 不變');

-- 篩選
select is((public.api_list_posts('{"category":"recruit"}') ->> 'total')::int, 6, 'category=recruit');
select is((public.api_list_posts('{"category":"language"}') ->> 'total')::int, 1, 'category=language');
select is((public.api_list_posts('{"subcategory":"找讀書夥伴"}') ->> 'total')::int, 4, 'subcategory');
select is((public.api_list_posts('{"recruit_status":"closed"}') ->> 'total')::int, 1, 'recruit_status=closed（P2）');
select is((public.api_list_posts('{"recruit_status":"open"}') ->> 'total')::int, 5, 'recruit_status=open');
select is((public.api_list_posts('{"need_type":"找模特"}') -> 'items' -> 0 ->> 'title'), 'L1 Photo Walk', 'need_type 等於');
select is((public.api_list_posts(jsonb_build_object('author_id', tests.pid('t_bob'))) ->> 'total')::int, 4, 'author_id（bob 的 L1–L4）');
select is((public.api_list_posts(jsonb_build_object('author_id', tests.pid('t_carol'))) ->> 'total')::int, 1, 'author_id=carol');
select is((public.api_list_posts('{"author_id":999999}') ->> 'total')::int, 0, 'author_id 不存在 → 0');
-- mode：online 同時包含 any；offline 同理；any 只含 any
select is(
  (select array_agg(distinct e ->> 'mode') from jsonb_array_elements(public.api_list_posts('{"mode":"online","page_size":50}') -> 'items') e),
  array['any','online'], 'mode=online 包含 online 與 any');
select is(
  (select array_agg(distinct e ->> 'mode') from jsonb_array_elements(public.api_list_posts('{"mode":"offline","page_size":50}') -> 'items') e),
  array['any','offline'], 'mode=offline 包含 offline 與 any');
select is(
  (select array_agg(distinct e ->> 'mode') from jsonb_array_elements(public.api_list_posts('{"mode":"any","page_size":50}') -> 'items') e),
  array['any'], 'mode=any 只含 any');
-- tag：名稱等於（name_key），可限定類別
select is((public.api_list_posts('{"tag":"攝影"}') ->> 'total')::int, 2, 'tag=攝影（P2、L1）');
select is((public.api_list_posts('{"tag":"  lightroom "}') ->> 'total')::int, 1, 'tag 不分大小寫、strip');
select is((public.api_list_posts('{"tag":"Light"}') ->> 'total')::int, 0, 'tag 是名稱等於，不是包含');
select is((public.api_list_posts('{"tag":"攝影","tag_category":"interest"}') ->> 'total')::int, 2, 'tag＋tag_category 相符');
select is((public.api_list_posts('{"tag":"攝影","tag_category":"skill"}') ->> 'total')::int, 0, 'tag＋tag_category 不符');
select is((public.api_list_posts('{"tag_category":"skill"}') ->> 'total')::int, (public.api_list_posts('{}') ->> 'total')::int, '只給 tag_category 不篩選');
-- q：title／body／標籤名稱包含，不分大小寫
select is((public.api_list_posts('{"q":"photo"}') ->> 'total')::int, 1, 'q 比對 title（不分大小寫）');
select is((public.api_list_posts('{"q":"街拍"}') ->> 'total')::int, 1, 'q 比對 body');
select is((public.api_list_posts('{"q":"lightroom"}') ->> 'total')::int, 1, 'q 比對標籤名稱');
select is((public.api_list_posts('{"q":"Python"}') ->> 'total')::int, 2, 'q=Python：P1 與 L1 的 body');
select is((public.api_list_posts('{"q":"  "}') ->> 'total')::int, (public.api_list_posts('{}') ->> 'total')::int, 'q 空白不篩選');
select is((public.api_list_posts('{"q":"100%"}') ->> 'total')::int, 0, 'q 的 % 當一般字元（不是 LIKE 萬用字元）');
select is((public.api_list_posts('{"q":"_"}') ->> 'total')::int, 0, 'q 的 _ 當一般字元');
select is((public.api_list_posts('{"q":"vue","category":"recruit"}') ->> 'total')::int, 1, '多條件 AND');
select is((public.api_list_posts('{"q":"vue","category":"course"}') ->> 'total')::int, 0, '多條件 AND（不符）');
select is((public.api_list_posts('{"category":""}') ->> 'total')::int, (public.api_list_posts('{}') ->> 'total')::int, '空字串篩選視為沒給');

-- popular：like_count + comment_count 遞減，同分維持新→舊
select tests.login_as(tests.pid('t_alice'));
select public.api_like_post(tests.t6_post('L2 日文'));
select public.api_like_post(tests.t6_post('L1 Photo Walk'));
select public.api_add_comment(tests.t6_post('L1 Photo Walk'), '{"body":"L1 comment"}');
select tests.login_as(tests.pid('t_dave'));
select is(
  (select array_agg(e ->> 'title' order by o) from jsonb_array_elements(public.api_list_posts('{"sort":"popular","page_size":5}') -> 'items') with ordinality t(e, o)),
  array['P2 招募','L1 Photo Walk','L2 日文','L5 same time','L4 讀書'], 'sort=popular：P2(4 留言＋1 讚)、L1(2)、L2(1)，同分 0 的維持新→舊');
select is(
  (select array_agg(e ->> 'title' order by o) from jsonb_array_elements(public.api_list_posts('{"sort":"newest","page_size":2}') -> 'items') with ordinality t(e, o)),
  array['L5 same time','L4 讀書'], 'sort=newest = 預設');
select is(
  (public.api_list_posts('{"sort":"popular","page":2,"page_size":1}') -> 'items' -> 0 ->> 'title'), 'L1 Photo Walk', 'popular 分頁');

-- 封鎖不影響論壇：作者照常顯示（雙向）
select tests.logout();
insert into public.blocks (blocker_id, blocked_id) values (tests.pid('t_dave'), tests.pid('t_bob'));
select tests.login_as(tests.pid('t_dave'));
select is((public.api_list_posts(jsonb_build_object('author_id', tests.pid('t_bob'))) ->> 'total')::int, 4, '我封鎖的人的貼文仍在列表中');
select is(tests.api_error(format('select public.api_get_post(%s)', tests.t6_post('L1 Photo Walk'))), 'ok', '封鎖者的貼文仍可讀取');
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error(format('select public.api_get_post(%s)', tests.t6_post('L1 Photo Walk'))), 'ok', '被封鎖者自己的貼文可讀');
select is(public.api_get_post(tests.t6_post('L1 Photo Walk')) -> 'author' ->> 'id', tests.pid('t_bob')::text, '作者欄位照常顯示');

-- ============================================================
-- 8. 刪除貼文
-- ============================================================
select tests.login_as(tests.pid('t_carol'));
select is(tests.api_error(format('select public.api_delete_post(%s)', tests.t6_post('P2 招募'))), '403:not_author', 'delete 非作者 → 403 not_author');
select is(tests.api_error($$select public.api_delete_post(999999)$$), '404:post_not_found', 'delete 不存在 → 404');
select tests.logout();
-- 準備一筆指向 P2 的邀請（刪除貼文後 post_id 應設為 null），並記下 P2 的 id
insert into public.invitations (sender_id, receiver_id, purpose, post_id)
  values (tests.pid('t_carol'), tests.pid('t_dave'), 'project', tests.t6_post('P2 招募'));
select set_config('t6.p2', tests.t6_post('P2 招募')::text, true);
select is(tests.t6_count($$select count(*) from public.post_tags where post_id = current_setting('t6.p2')::bigint$$), 1::bigint, '刪除前 P2 有 1 個 post_tag');
select is(tests.t6_count($$select count(*) from public.post_likes where post_id = current_setting('t6.p2')::bigint$$), 1::bigint, '刪除前 P2 有 1 個 like');
select is(tests.t6_count($$select count(*) from public.post_comments where post_id = current_setting('t6.p2')::bigint$$), 4::bigint, '刪除前 P2 有 4 則留言');
select is(tests.t6_count($$select count(*) from public.saved_posts where post_id = current_setting('t6.p2')::bigint$$), 2::bigint, '刪除前 P2 有 2 個收藏（bob、carol）');
select tests.login_as(tests.pid('t_alice'));
select lives_ok(format('select public.api_delete_post(%s)', tests.t6_post('P2 招募')), 'delete 成功');
select is(tests.t6_count($$select count(*) from public.posts where id = current_setting('t6.p2')::bigint$$), 0::bigint, '貼文已刪除');
select is(tests.t6_count($$select count(*) from public.post_comments where post_id = current_setting('t6.p2')::bigint$$), 0::bigint, '留言連同刪除');
select is(tests.t6_count($$select count(*) from public.post_likes where post_id = current_setting('t6.p2')::bigint$$), 0::bigint, 'likes 連同刪除');
select is(tests.t6_count($$select count(*) from public.saved_posts where post_id = current_setting('t6.p2')::bigint$$), 0::bigint, 'saved_posts 連同刪除');
select is(tests.t6_count($$select count(*) from public.post_tags where post_id = current_setting('t6.p2')::bigint$$), 0::bigint, 'post_tags 連同刪除');
select is(tests.t6_count($$select count(*) from public.invitations where post_id is null and sender_id = (select id from public.profiles where username = 't_carol')$$), 1::bigint, '邀請保留，post_id 設為 null');
select is(tests.api_error('select public.api_get_post(' || current_setting('t6.p2') || ')'), '404:post_not_found', '刪除後 get → 404');
select is(tests.api_error('select public.api_like_post(' || current_setting('t6.p2') || ')'), '404:post_not_found', '刪除後 like → 404');
select is(tests.api_error('select public.api_delete_post(' || current_setting('t6.p2') || ')'), '404:post_not_found', '重複刪除 → 404');
select is(tests.api_error(format('select public.api_get_post(%s)', tests.t6_post('L2 日文'))), 'ok', '其他貼文不受影響');
select tests.login_as(tests.pid('t_carol'));
select is(
  (select array_agg(e ->> 'title' order by o) from jsonb_array_elements(public.api_list_saved_posts()) with ordinality t(e, o)),
  array['P-ex2'], '被刪除的貼文不會出現在收藏清單');

-- ============================================================
-- 9. app.post_summary（給 T11）
-- ============================================================
select tests.logout();
select is(app.post_summary(tests.pid('t_dave'), 999999), null::jsonb, 'post_summary 不存在 → null');
select is(tests.keys(app.post_summary(tests.pid('t_dave'), tests.t6_post('L2 日文'))),
  tests.sorted(array['id','author','category','subcategory','title','excerpt','need_type','mode','time_slots','headcount',
    'recruit_status','image_url','tags','like_count','comment_count','liked_by_me','saved_by_me','created_at']), 'post_summary = PostSummary');
select is(app.post_summary(tests.pid('t_alice'), tests.t6_post('L2 日文')) ->> 'liked_by_me', 'true', 'post_summary 依 viewer 計算 liked_by_me');
select is(app.post_summary(tests.pid('t_dave'), tests.t6_post('L2 日文')) ->> 'liked_by_me', 'false', 'post_summary viewer 不同 → false');
select is(app.post_summary(tests.pid('t_dave'), tests.t6_post('L2 日文')) ->> 'like_count', '1', 'post_summary like_count');

-- ============================================================
-- 10. rate limit
-- ============================================================
select tests.login_as(tests.pid('t_erin'));
select is(
  (select count(*)::int from generate_series(1, 20) g where public.api_create_post(tests.t6_body(jsonb_build_object('title', 'R' || g))) is not null),
  20, 'create_post 一小時內 20 篇可');
select is(tests.api_error($$select public.api_create_post(tests.t6_body('{"title":"R21"}'))$$), '429:rate_limited', '第 21 篇 → 429 rate_limited');
select is(tests.t6_count($$select count(*) from public.posts where title = 'R21'$$), 0::bigint, '被限流的貼文沒有建立');
select is(
  (select count(*)::int from generate_series(1, 60) g where public.api_add_comment(tests.t6_post('R1'), jsonb_build_object('body', 'rc' || g)) is not null),
  60, 'add_comment 一小時內 60 則可');
select is(tests.api_error(format('select public.api_add_comment(%s, ''{"body":"rc61"}'')', tests.t6_post('R1'))), '429:rate_limited', '第 61 則 → 429');
select is(tests.api_error(format('select public.api_add_comment(%s, ''{"body":""}'')', tests.t6_post('R1'))), '422:validation_error', '限流之下，驗證錯誤仍先被檢查');
select is(tests.api_error($$select public.api_update_post(0, '{}')$$), '404:post_not_found', 'update 不受 create 限流影響');
select is(
  (select count(*)::int from generate_series(1, 60) g where public.api_update_post(tests.t6_post('R1'), jsonb_build_object('title', 'R1')) is not null),
  60, 'update_post 一小時內 60 次可');
select is(tests.api_error(format('select public.api_update_post(%s, ''{"title":"R1"}'')', tests.t6_post('R1'))), '429:rate_limited', '第 61 次 update_post → 429');

select * from finish();
rollback;
