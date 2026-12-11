-- T4：profile＋users（19 支 RPC）。行為對照 mock handlers/{profile,users}.ts 與其 spec。
-- 不依賴 seed；fixture 的 username 一律以 t_ 開頭。
begin;
select plan(211);

delete from app.dev_flags;

select tests.create_user('t_alice');
select tests.create_user('t_bob');
select tests.create_user('t_carol');
select tests.create_user('t_dave');
select tests.create_user('t_erin');
select tests.create_user('t_inactive', '{"is_active": false}');
select tests.create_user('t_spammer');

-- 登入狀態下的斷言要讀表核對資料，但資料表對 authenticated 零存取：用 DEFINER helper 以 owner 身分執行（隨 rollback 消失）。
create function tests.q(p_sql text) returns text
language plpgsql security definer set search_path = '' as $$
declare r text;
begin
  execute p_sql into r;
  return r;
end $$;
grant execute on function tests.q(text) to anon, authenticated;

-- ============================================================
-- 1. 權限：19 支 RPC 只有 authenticated 可執行，且都是 DEFINER＋search_path=''
-- ============================================================
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'api_update_profile','api_list_my_tags','api_add_my_tag','api_update_my_tag','api_delete_my_tag','api_search_tags',
      'api_get_profile','api_save_user','api_unsave_user','api_list_saved_users','api_block_user','api_unblock_user',
      'api_list_blocks','api_report_user','api_give_badge','api_withdraw_badge','api_list_my_badges',
      'api_hide_my_badge','api_restore_my_badge')),
  19, '19 支 RPC 都存在');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'api_update_profile','api_list_my_tags','api_add_my_tag','api_update_my_tag','api_delete_my_tag','api_search_tags',
      'api_get_profile','api_save_user','api_unsave_user','api_list_saved_users','api_block_user','api_unblock_user',
      'api_list_blocks','api_report_user','api_give_badge','api_withdraw_badge','api_list_my_badges',
      'api_hide_my_badge','api_restore_my_badge')
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')
      and p.prosecdef
      and p.proconfig @> array['search_path=""']),
  19, '19 支 RPC：authenticated 可執行、anon 不可、DEFINER、search_path 為空');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname in ('badge_label','badge_summaries','user_tag_json')
      and not has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')),
  3, '3 支 app helper 不開放給 client');

select tests.login_anon();
select ok(tests.api_error($$select public.api_get_profile(1)$$) like '42501:%', 'anon 呼叫 api_get_profile → 42501');
select ok(tests.api_error($$select public.api_list_my_tags()$$) like '42501:%', 'anon 呼叫 api_list_my_tags → 42501');
select tests.logout();

select tests.login_as(tests.pid('t_inactive'));
select is(tests.api_error($$select public.api_list_my_tags()$$), '401:unauthorized', '停用帳號 → 401 unauthorized');
select tests.logout();

-- ============================================================
-- 2. api_update_profile
-- ============================================================
select tests.login_as(tests.pid('t_alice'));
select is(
  tests.keys(public.api_update_profile('{}'::jsonb)),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade','email','bio',
                     'collab_modes','time_slots','created_at','profile_completed','is_admin']),
  'update_profile 回傳 Me 的 14 個 key');
select is(
  public.api_update_profile('{"bio":"會寫 Python","grade":"大三"}'::jsonb) ->> 'bio', '會寫 Python', 'update_profile：更新 bio');
select is((public.api_update_profile('{}'::jsonb)) ->> 'grade', '大三', 'update_profile：更新 grade');
select is((public.api_update_profile('{}'::jsonb)) ->> 'nickname', 't_alice', 'update_profile：沒給的欄位保留（nickname）');
select is((public.api_update_profile('{"nickname":"  小愛  "}'::jsonb)) ->> 'nickname', '小愛', 'update_profile：nickname 去除前後空白');
select is(
  (public.api_update_profile('{"school":"政大","department":"資管","collab_modes":["online","group"],"time_slots":["flexible"]}'::jsonb)) ->> 'school',
  '政大', 'update_profile：school');
select is(
  tests.q($q$select to_jsonb(collab_modes)::text from public.profiles where username = 't_alice'$q$)::jsonb,
  '["online","group"]'::jsonb, 'update_profile：collab_modes 照給的順序存入');
select is(
  (public.api_update_profile('{"avatar_url":"https://abc.supabase.co/storage/v1/object/public/images/u1/a.png"}'::jsonb)) ->> 'avatar_url',
  'https://abc.supabase.co/storage/v1/object/public/images/u1/a.png', 'update_profile：設定 avatar_url');
select is(
  (public.api_update_profile('{"avatar_url":null}'::jsonb)) -> 'avatar_url', 'null'::jsonb, 'update_profile：avatar_url=null 清除頭像');
select is(tests.api_error($$select public.api_update_profile('{"avatar_url":"javascript:alert(1)"}'::jsonb)$$), '422:validation_error', 'update_profile：avatar_url 不接受 javascript: → 422');
select is(tests.api_error($$select public.api_update_profile('{"avatar_url":"http://example.test/a.png"}'::jsonb)$$), '422:validation_error', 'update_profile：avatar_url 不接受 http: → 422');
select is(tests.api_error($$select public.api_update_profile('{"avatar_url":"data:image/png;base64,AAAA"}'::jsonb)$$), '422:validation_error', 'update_profile：avatar_url 不接受 data: → 422');
select is(tests.api_error($$select public.api_update_profile('{"avatar_url":"//evil.test/a.png"}'::jsonb)$$), '422:validation_error', 'update_profile：avatar_url 不接受 protocol-relative → 422');
select is((public.api_update_profile('{"avatar_url":"/demo/avatars/a.png"}'::jsonb)) ->> 'avatar_url', '/demo/avatars/a.png', 'update_profile：avatar_url 接受 /demo/ 路徑');
select is((public.api_update_profile('{"avatar_url":""}'::jsonb)) ->> 'avatar_url', '', 'update_profile：avatar_url 接受空字串');
-- 圖片網址只收自家 Storage public bucket（或 /demo/）；其他 https 一律擋
select is(tests.api_error($$select public.api_update_profile('{"avatar_url":"https://example.test/a.png"}'::jsonb)$$), '422:validation_error', 'update_profile：avatar_url 不接受任意 https 網址 → 422');
select is(tests.api_error($$select public.api_update_profile('{"avatar_url":"https://abc.supabase.co/storage/v1/object/public/other/a.png"}'::jsonb)$$), '422:validation_error', 'update_profile：avatar_url 不接受其他 bucket → 422');
select is(tests.api_error($$select public.api_update_profile('{"avatar_url":"http://abc.supabase.co/storage/v1/object/public/images/u1/a.png"}'::jsonb)$$), '422:validation_error', 'update_profile：非本機的 http Storage 網址 → 422');
select is((public.api_update_profile('{"avatar_url":"http://127.0.0.1:54321/storage/v1/object/public/images/u1/a.png"}'::jsonb)) ->> 'avatar_url', 'http://127.0.0.1:54321/storage/v1/object/public/images/u1/a.png', 'update_profile：本機 Storage（http://127.0.0.1）網址可');
select tests.logout();
select tests.create_user('t_gavatar', '{"avatar_url":"https://lh3.googleusercontent.com/a/x"}');
select tests.login_as(tests.pid('t_gavatar'));
select is((public.api_update_profile('{"nickname":"G","avatar_url":"https://lh3.googleusercontent.com/a/x"}'::jsonb)) ->> 'avatar_url', 'https://lh3.googleusercontent.com/a/x', 'update_profile：原樣送回 Google 頭像（未變更）不被擋');
select is(tests.api_error($$select public.api_update_profile('{"avatar_url":"https://lh3.googleusercontent.com/a/y"}'::jsonb)$$), '422:validation_error', 'update_profile：改成其他 Google 頭像網址 → 422');
select tests.logout();
select tests.login_as(tests.pid('t_alice'));
select is(
  (public.api_update_profile('{"nickname":null,"bio":null}'::jsonb)) ->> 'nickname', '小愛', 'update_profile：其他欄位 null 視為沒給');
select is((public.api_update_profile('{"grade":""}'::jsonb)) ->> 'grade', '', 'update_profile：grade 可清空');
select is(
  (public.api_update_profile('{"grade":"大三"}'::jsonb)) -> 'collab_modes', '["online","group"]'::jsonb, 'update_profile：collab_modes 保留');

select is(tests.api_error($$select public.api_update_profile('{"nickname":"   "}'::jsonb)$$), '422:validation_error', 'update_profile：nickname 空白');
select is(tests.api_error(format('select public.api_update_profile(%L::jsonb)', jsonb_build_object('nickname', repeat('a', 31)))), '422:validation_error', 'update_profile：nickname 31 字');
select is(tests.api_error(format('select public.api_update_profile(%L::jsonb)', jsonb_build_object('nickname', repeat('a', 30)))), 'ok', 'update_profile：nickname 30 字可以');
select is(tests.api_error(format('select public.api_update_profile(%L::jsonb)', jsonb_build_object('school', repeat('a', 51)))), '422:validation_error', 'update_profile：school 51 字');
select is(tests.api_error(format('select public.api_update_profile(%L::jsonb)', jsonb_build_object('department', repeat('a', 51)))), '422:validation_error', 'update_profile：department 51 字');
select is(tests.api_error($$select public.api_update_profile('{"grade":"高一"}'::jsonb)$$), '422:validation_error', 'update_profile：grade 不在清單');
select is(tests.api_error(format('select public.api_update_profile(%L::jsonb)', jsonb_build_object('bio', repeat('a', 501)))), '422:validation_error', 'update_profile：bio 501 字');
select is(tests.api_error($$select public.api_update_profile('{"collab_modes":["martian"]}'::jsonb)$$), '422:validation_error', 'update_profile：collab_modes 非法值');
select is(tests.api_error($$select public.api_update_profile('{"time_slots":["noon"]}'::jsonb)$$), '422:validation_error', 'update_profile：time_slots 非法值');
select is(tests.api_error($$select public.api_update_profile('{"collab_modes":"online"}'::jsonb)$$), '422:validation_error', 'update_profile：collab_modes 不是陣列');
select is(tests.api_error($$select public.api_update_profile('{"school":5}'::jsonb)$$), '422:validation_error', 'update_profile：school 不是字串');
select is(tests.api_error($$select public.api_update_profile('[]'::jsonb)$$), '422:validation_error', 'update_profile：body 不是物件');
select is(
  tests.q($q$select nickname from public.profiles where username = 't_alice'$q$), repeat('a', 30), 'update_profile：錯誤的呼叫不改資料（維持上一次成功的 nickname）');

-- ============================================================
-- 3. 我的標籤
-- ============================================================
select is(
  tests.keys(public.api_add_my_tag('{"name":"微積分","category":"course","kind":"have"}'::jsonb)),
  tests.sorted(array['id','tag','kind','note']), 'add_my_tag 回傳 UserTag 的 key');
select is(
  public.api_add_my_tag('{"name":" Python ","category":"skill","kind":"have","note":"熟"}'::jsonb) -> 'tag' ->> 'name',
  'Python', 'add_my_tag：名稱去除前後空白');
select is(
  tests.q($q$select ut.note from public.user_tags ut join public.tags t on t.id = ut.tag_id join public.profiles p on p.id = ut.user_id where p.username = 't_alice' and ut.kind = 'have' and t.name_key = 'python'$q$), '熟', 'add_my_tag：note 存入');
select is(
  tests.keys(public.api_add_my_tag('{"name":"日文口說","category":"language","kind":"want"}'::jsonb) -> 'tag'),
  tests.sorted(array['id','name','category']), 'add_my_tag：tag 是 TagRef');
select is(
  tests.q($q$select created_by from public.tags where name_key = '日文口說'$q$), tests.pid('t_alice')::text, 'add_my_tag：新標籤記錄建立者');
select is(public.api_add_my_tag('{"name":"準時","category":"trait","kind":"have"}'::jsonb) ->> 'note', '', 'add_my_tag：note 預設空字串');
select is(public.api_add_my_tag('{"name":"想學彈吉他","category":"need","kind":"want"}'::jsonb) -> 'tag' ->> 'category', 'need', 'add_my_tag：need 的 want');
select is(public.api_add_my_tag('{"name":"微積分","category":"course","kind":"want"}'::jsonb) ->> 'kind', 'want', 'add_my_tag：同標籤不同 kind 可以');

select is(tests.api_error($$select public.api_add_my_tag('{"name":"微積分","category":"course","kind":"have"}'::jsonb)$$), '409:tag_exists', 'add_my_tag：同標籤同 kind → 409 tag_exists');
select is(tests.api_error($$select public.api_add_my_tag('{"name":"  PYTHON ","category":"skill","kind":"have"}'::jsonb)$$), '409:tag_exists', 'add_my_tag：不分大小寫與空白視為同標籤');
select is(tests.api_error($$select public.api_add_my_tag('{"name":"x","category":"trait","kind":"want"}'::jsonb)$$), '422:invalid_tag_kind', 'add_my_tag：trait 不能 want');
select is(tests.api_error($$select public.api_add_my_tag('{"name":"x","category":"need","kind":"have"}'::jsonb)$$), '422:invalid_tag_kind', 'add_my_tag：need 不能 have');
select is(tests.api_error($$select public.api_add_my_tag('{"name":"   ","category":"skill","kind":"have"}'::jsonb)$$), '422:invalid_tag_name', 'add_my_tag：空名稱');
select is(tests.api_error(format('select public.api_add_my_tag(%L::jsonb)', jsonb_build_object('name', repeat('a', 41), 'category', 'skill', 'kind', 'have'))), '422:invalid_tag_name', 'add_my_tag：名稱 41 字');
select is(tests.api_error(format('select public.api_add_my_tag(%L::jsonb)', jsonb_build_object('name', repeat('a', 40), 'category', 'skill', 'kind', 'have'))), 'ok', 'add_my_tag：名稱 40 字可以');
select is(tests.api_error($$select public.api_add_my_tag('{"name":"x","category":"nope","kind":"have"}'::jsonb)$$), '422:invalid_tag_category', 'add_my_tag：類別不合法');
select is(tests.api_error($$select public.api_add_my_tag('{"name":"x","category":"skill","kind":"both"}'::jsonb)$$), '422:validation_error', 'add_my_tag：kind 不合法');
select is(tests.api_error(format('select public.api_add_my_tag(%L::jsonb)', jsonb_build_object('name', 'x', 'category', 'skill', 'kind', 'have', 'note', repeat('a', 101)))), '422:validation_error', 'add_my_tag：note 101 字');
select is(tests.api_error($$select public.api_add_my_tag('{"category":"skill","kind":"have"}'::jsonb)$$), '422:validation_error', 'add_my_tag：缺 name');
select is(
  tests.q($q$select count(*) from public.tags where name_key = 'x' or name_key = repeat('a', 41)$q$), '0', 'add_my_tag：錯誤不會留下半成品標籤');


-- list：類別順序 course, skill, language, sport, interest, trait, need，再依 id
select is(
  (select array_agg((e -> 'tag' ->> 'name') || ':' || (e ->> 'kind') order by o)
     from jsonb_array_elements(public.api_list_my_tags()) with ordinality t(e, o)),
  array['微積分:have', '微積分:want', 'Python:have', repeat('a', 40) || ':have', '日文口說:want', '準時:have', '想學彈吉他:want'],
  'list_my_tags：依類別順序（need 殿後），同類別依 id');
select is(public.api_list_my_tags() -> 0 ->> 'id', tests.q($q$select min(ut.id) from public.user_tags ut join public.profiles p on p.id = ut.user_id where p.username = 't_alice' and ut.kind = 'have'$q$), 'list_my_tags：UserTag.id 是 user_tags.id');
select tests.login_as(tests.pid('t_bob'));
select is(public.api_list_my_tags(), '[]'::jsonb, 'list_my_tags：沒有標籤 → []');

-- update_my_tag
select tests.logout();
create temp table t4_ids as
  select
    (select ut.id from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = tests.pid('t_alice') and t.name_key = '微積分' and ut.kind = 'have') as calc_have,
    (select ut.id from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = tests.pid('t_alice') and t.name_key = '微積分' and ut.kind = 'want') as calc_want,
    (select ut.id from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = tests.pid('t_alice') and t.name_key = 'python') as py,
    (select ut.id from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = tests.pid('t_alice') and t.name_key = '準時') as trait_have,
    (select ut.id from public.user_tags ut join public.tags t on t.id = ut.tag_id
      where ut.user_id = tests.pid('t_alice') and t.name_key = '想學彈吉他') as need_want;
grant select on t4_ids to authenticated;
select tests.login_as(tests.pid('t_alice'));

select is(
  (public.api_update_my_tag((select py from t4_ids), '{"note":"很熟"}'::jsonb)) ->> 'note', '很熟', 'update_my_tag：只改 note');
select is(
  (public.api_update_my_tag((select py from t4_ids), '{"note":"很熟"}'::jsonb)) -> 'tag' ->> 'name', 'Python', 'update_my_tag：只改 note 不換標籤');
select is(
  tests.keys(public.api_update_my_tag((select py from t4_ids), '{}'::jsonb)), tests.sorted(array['id','tag','kind','note']), 'update_my_tag：空 body 回傳 UserTag');
select is(
  (public.api_update_my_tag((select py from t4_ids), '{"name":"Rust"}'::jsonb)) -> 'tag' ->> 'name', 'Rust', 'update_my_tag：改名換成同類別的新標籤');
select is(
  tests.q($q$select category from public.tags where name_key = 'rust'$q$), 'skill', 'update_my_tag：新標籤沿用原類別');
select is(
  (public.api_update_my_tag((select py from t4_ids), '{"name":"python"}'::jsonb)) -> 'tag' ->> 'name', 'Python', 'update_my_tag：改名成既有標籤會換成該標籤（保留原名）');
select is(
  (public.api_update_my_tag((select calc_have from t4_ids), '{"kind":"have","name":" 微積分 "}'::jsonb)) -> 'tag' ->> 'name', '微積分', 'update_my_tag：改名成自己現有的標籤不算重複');
select is(tests.api_error(format('select public.api_update_my_tag(%s, %L::jsonb)', (select calc_have from t4_ids), '{"kind":"want"}')), '409:tag_exists', 'update_my_tag：改 kind 後與既有重複 → 409 tag_exists');
select is(tests.api_error(format('select public.api_update_my_tag(%s, %L::jsonb)', (select calc_have from t4_ids), '{"name":"Python"}')), 'ok', 'update_my_tag：改名成另一個 have 標籤（不同類別視為新標籤）');
select is(tests.api_error(format('select public.api_update_my_tag(%s, %L::jsonb)', (select trait_have from t4_ids), '{"kind":"want"}')), '422:invalid_tag_kind', 'update_my_tag：trait 改成 want → 422 invalid_tag_kind');
select is(tests.api_error(format('select public.api_update_my_tag(%s, %L::jsonb)', (select need_want from t4_ids), '{"kind":"have"}')), '422:invalid_tag_kind', 'update_my_tag：need 改成 have → 422 invalid_tag_kind');
select is(tests.api_error(format('select public.api_update_my_tag(%s, %L::jsonb)', (select calc_want from t4_ids), '{"name":"   "}')), '422:invalid_tag_name', 'update_my_tag：空名稱');
select is(tests.api_error(format('select public.api_update_my_tag(%s, %L::jsonb)', (select calc_want from t4_ids), jsonb_build_object('note', repeat('a', 101))::text)), '422:validation_error', 'update_my_tag：note 101 字');
select is(tests.api_error(format('select public.api_update_my_tag(%s, %L::jsonb)', (select calc_want from t4_ids), '{"kind":"maybe"}')), '422:validation_error', 'update_my_tag：kind 不合法');
select is(tests.api_error('select public.api_update_my_tag(999999, ''{}''::jsonb)'), '404:not_found', 'update_my_tag：不存在 → 404 not_found');

-- 別人的標籤 → 404（update 與 delete）
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error(format('select public.api_update_my_tag(%s, %L::jsonb)', (select calc_want from t4_ids), '{"note":"x"}')), '404:not_found', 'update_my_tag：別人的標籤 → 404');
select is(tests.api_error(format('select public.api_delete_my_tag(%s)', (select calc_want from t4_ids))), '404:not_found', 'delete_my_tag：別人的標籤 → 404');
select tests.login_as(tests.pid('t_alice'));
select is(tests.api_error(format('select public.api_delete_my_tag(%s)', (select calc_want from t4_ids))), 'ok', 'delete_my_tag：刪除自己的標籤');
select is(tests.api_error(format('select public.api_delete_my_tag(%s)', (select calc_want from t4_ids))), '404:not_found', 'delete_my_tag：再刪一次 → 404');
select is(
  tests.q($q$select count(*) from public.tags where name_key = '微積分'$q$), '1', 'delete_my_tag：只刪 user_tags，標籤本身保留');

-- 每個 kind 上限 40
select tests.logout();
insert into public.user_tags (user_id, tag_id, kind)
  select tests.pid('t_dave'), app.resolve_tag('interest', 'lim_' || g, null), 'want' from generate_series(1, 40) g;
insert into public.user_tags (user_id, tag_id, kind)
  select tests.pid('t_dave'), app.resolve_tag('interest', 'limh_' || g, null), 'have' from generate_series(1, 39) g;
select tests.login_as(tests.pid('t_dave'));
select is(tests.api_error($$select public.api_add_my_tag('{"name":"one_more","category":"interest","kind":"want"}'::jsonb)$$), '422:too_many_tags', 'add_my_tag：第 41 個 want → 422 too_many_tags');
select is(tests.api_error($$select public.api_add_my_tag('{"name":"one_more","category":"interest","kind":"have"}'::jsonb)$$), 'ok', 'add_my_tag：have 還沒滿（第 40 個）可以');
select is(tests.api_error($$select public.api_add_my_tag('{"name":"one_more2","category":"interest","kind":"have"}'::jsonb)$$), '422:too_many_tags', 'add_my_tag：第 41 個 have → 422');
select is(
  tests.api_error(format('select public.api_update_my_tag(%s, %L::jsonb)',
    tests.q($q$select ut.id from public.user_tags ut join public.tags t on t.id = ut.tag_id join public.profiles p on p.id = ut.user_id where p.username = 't_dave' and t.name_key = 'limh_1'$q$),
    '{"kind":"want"}')),
  '422:too_many_tags', 'update_my_tag：改成已滿的 kind → 422 too_many_tags');
select is(
  tests.api_error(format('select public.api_update_my_tag(%s, %L::jsonb)',
    tests.q($q$select ut.id from public.user_tags ut join public.tags t on t.id = ut.tag_id join public.profiles p on p.id = ut.user_id where p.username = 't_dave' and t.name_key = 'limh_1'$q$),
    '{"note":"ok"}')),
  'ok', 'update_my_tag：kind 沒變時，已滿也能改 note');

-- search_tags
select tests.logout();
insert into public.tags (name, name_key, category, is_preset) values
  ('SrchPreset', 'srchpreset', 'skill', true),
  ('SrchPlain', 'srchplain', 'skill', false),
  ('SrchBusy', 'srchbusy', 'skill', false),
  ('SrchCourse', 'srchcourse', 'course', false);
insert into public.user_tags (user_id, tag_id, kind)
  select p.id, t.id, 'have' from public.profiles p, public.tags t
   where t.name_key = 'srchbusy' and p.username in ('t_bob', 't_carol');
select tests.login_as(tests.pid('t_alice'));
select is(
  tests.tag_names(public.api_search_tags('{"category":"skill","q":"srch"}'::jsonb)),
  array['SrchPreset', 'SrchBusy', 'SrchPlain'], 'search_tags：preset 優先 → 使用次數遞減 → 名稱');
select is(
  tests.keys(public.api_search_tags('{"category":"skill","q":"srch"}'::jsonb) -> 0), tests.sorted(array['id','name','category']), 'search_tags：TagRef');
select is(
  tests.tag_names(public.api_search_tags('{"q":"  SRCHCOURSE "}'::jsonb)), array['SrchCourse'], 'search_tags：q 去空白、不分大小寫，不限類別');
select is(
  jsonb_array_length(public.api_search_tags('{"category":"skill","q":"srch","limit":2}'::jsonb)), 2, 'search_tags：limit');
select is(
  jsonb_array_length(public.api_search_tags('{"category":"skill","q":"srch","limit":0}'::jsonb)), 1, 'search_tags：limit 夾到下限 1');
select is(
  jsonb_array_length(public.api_search_tags('{"limit":9999}'::jsonb)) <= 50, true, 'search_tags：limit 夾到上限 50');
select is(public.api_search_tags('{"q":"%"}'::jsonb), '[]'::jsonb, 'search_tags：q 的 % 不是萬用字元');
select is(
  jsonb_array_length(public.api_search_tags(null)) > 0, true, 'search_tags：p_query 為 null 也可以');
select is(tests.api_error($$select public.api_search_tags('{"category":"nope"}'::jsonb)$$), '422:invalid_tag_category', 'search_tags：類別不合法');
select tests.logout();

-- ============================================================
-- 4. profile_completed 與 update_profile
-- ============================================================
select tests.login_as(tests.pid('t_erin'));
select is((public.api_update_profile('{"school":"政大","department":"資管","grade":"大二"}'::jsonb)) ->> 'profile_completed', 'false', 'profile_completed：只有基本欄位 → false');
select is((public.api_add_my_tag('{"name":"統計","category":"course","kind":"have"}'::jsonb)) ->> 'kind', 'have', 'erin 加 have');
select is((public.api_update_profile('{}'::jsonb)) ->> 'profile_completed', 'false', 'profile_completed：有 have 沒 want → false');
select is((public.api_add_my_tag('{"name":"日文","category":"language","kind":"want"}'::jsonb)) ->> 'kind', 'want', 'erin 加 want');
select is((public.api_update_profile('{}'::jsonb)) ->> 'profile_completed', 'true', 'profile_completed：補齊 → true（同 spec §7.1）');
select tests.logout();

-- ============================================================
-- 5. api_get_profile
-- ============================================================
-- alice 與 bob 已連結（含 purpose），carol 對 alice 有 pending 邀請，dave 封鎖 alice，alice 封鎖 erin
insert into public.invitations (sender_id, receiver_id, purpose, message, status)
  values (tests.pid('t_alice'), tests.pid('t_bob'), 'course', 'hi', 'accepted');
insert into public.connections (user_a_id, user_b_id, purpose, invitation_id)
  select least(tests.pid('t_alice'), tests.pid('t_bob')), greatest(tests.pid('t_alice'), tests.pid('t_bob')), 'course', i.id
    from public.invitations i where i.sender_id = tests.pid('t_alice') and i.receiver_id = tests.pid('t_bob');
insert into public.invitations (sender_id, receiver_id, purpose, message)
  values (tests.pid('t_carol'), tests.pid('t_alice'), 'skill', 'yo');
insert into public.blocks (blocker_id, blocked_id) values (tests.pid('t_dave'), tests.pid('t_alice'));
insert into public.exchange_records (user_id, partner_id, title, happened_at)
  values (tests.pid('t_bob'), tests.pid('t_carol'), '讀書會', app.now_tpe()), (tests.pid('t_carol'), tests.pid('t_bob'), '回訪', app.now_tpe());
insert into public.badges (receiver_id, giver_id, badge_type)
  values (tests.pid('t_bob'), tests.pid('t_carol'), 'leader');

select tests.login_as(tests.pid('t_alice'));
select is(
  tests.keys(public.api_get_profile(tests.pid('t_bob'))),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade',
    'have_tags','want_tags','trait_tags','need_tags','collab_modes','time_slots','match','is_saved','connection_status',
    'bio','tags','badges','stats','connection','is_blocked_by_me']),
  'get_profile：Profile 的 22 個 key');
select is(public.api_get_profile(tests.pid('t_bob')) -> 'match', 'null'::jsonb, 'get_profile：match 一律為 null');
select is(public.api_get_profile(tests.pid('t_bob')) ->> 'connection_status', 'connected', 'get_profile：已連結');
select is(
  public.api_get_profile(tests.pid('t_bob')) -> 'connection',
  jsonb_build_object('status', 'connected', 'invitation_id', null, 'connection_id',
    tests.q($q$select c.id from public.connections c join public.profiles a on a.username = 't_alice' join public.profiles b on b.username = 't_bob' where c.user_a_id = least(a.id, b.id) and c.user_b_id = greatest(a.id, b.id)$q$)::bigint,
    'purpose', 'course'),
  'get_profile：connection（connected）');
select is(
  public.api_get_profile(tests.pid('t_carol')) -> 'connection',
  jsonb_build_object('status', 'pending_received', 'invitation_id',
    tests.q($q$select i.id from public.invitations i join public.profiles a on a.username = 't_carol' join public.profiles b on b.username = 't_alice' where i.sender_id = a.id and i.receiver_id = b.id$q$)::bigint,
    'connection_id', null, 'purpose', null),
  'get_profile：connection（pending_received）');
select is(
  public.api_get_profile(tests.pid('t_alice')) -> 'connection',
  '{"status":"self","invitation_id":null,"connection_id":null,"purpose":null}'::jsonb, 'get_profile：看自己 → self');
select is(
  public.api_get_profile(tests.pid('t_bob')) -> 'stats',
  '{"connection_count":1,"exchange_count":2,"badge_count":1}'::jsonb, 'get_profile：stats（連結數、交流數、badge 數）');
select is(public.api_get_profile(tests.pid('t_bob')) ->> 'is_blocked_by_me', 'false', 'get_profile：is_blocked_by_me=false');
select is(public.api_get_profile(tests.pid('t_bob')) ->> 'bio', '', 'get_profile：bio');
select is(
  public.api_get_profile(tests.pid('t_bob')) -> 'badges',
  '[{"badge_type":"leader","label":"帶隊能力","count":1,"given_by_me":false}]'::jsonb, 'get_profile：badges 彙總');
select is(tests.api_error(format('select public.api_get_profile(%s)', tests.pid('t_dave'))), '404:user_not_found', 'get_profile：對方封鎖我 → 404 user_not_found');
select is(tests.api_error('select public.api_get_profile(999999)'), '404:user_not_found', 'get_profile：不存在 → 404');
select is(tests.api_error(format('select public.api_get_profile(%s)', tests.pid('t_inactive'))), '404:user_not_found', 'get_profile：停用者 → 404');

-- tags 排序：類別順序 → have 在 want 前 → id
select tests.login_as(tests.pid('t_bob'));
select is(
  (select array_agg((e -> 'tag' ->> 'name') || ':' || (e ->> 'kind') order by o)
     from jsonb_array_elements(public.api_get_profile(tests.pid('t_alice')) -> 'tags') with ordinality t(e, o)),
  array['Python:have', 'Python:have', repeat('a', 40) || ':have', '日文口說:want', '準時:have', '想學彈吉他:want'],
  'get_profile：tags 依類別順序，同類別 have 在前');
select is(
  (select count(*)::int from jsonb_array_elements(public.api_get_profile(tests.pid('t_alice')) -> 'have_tags')), 3,
  'get_profile：have_tags 不含 trait');
select tests.logout();

-- 我封鎖對方仍可看
select tests.login_as(tests.pid('t_alice'));
select is(tests.api_error(format('select public.api_block_user(%s)', tests.pid('t_erin'))), 'ok', 'alice 封鎖 erin');
select is(public.api_get_profile(tests.pid('t_erin')) ->> 'is_blocked_by_me', 'true', 'get_profile：我封鎖對方仍可查看，is_blocked_by_me=true');
select tests.login_as(tests.pid('t_erin'));
select is(tests.api_error(format('select public.api_get_profile(%s)', tests.pid('t_alice'))), '404:user_not_found', 'get_profile：被 alice 封鎖的 erin 看 alice → 404');
select tests.logout();

-- ============================================================
-- 6. 收藏
-- ============================================================
select tests.login_as(tests.pid('t_alice'));
select is(tests.api_error(format('select public.api_save_user(%s)', tests.pid('t_alice'))), '400:cannot_save_self', 'save_user：自己 → 400 cannot_save_self');
select is(tests.api_error('select public.api_save_user(999999)'), '404:user_not_found', 'save_user：不存在 → 404');
select is(tests.api_error(format('select public.api_save_user(%s)', tests.pid('t_inactive'))), '404:user_not_found', 'save_user：停用者 → 404');
select is(tests.api_error(format('select public.api_save_user(%s)', tests.pid('t_dave'))), '404:user_not_found', 'save_user：對方封鎖我 → 404');
select is(tests.api_error(format('select public.api_save_user(%s)', tests.pid('t_erin'))), '404:user_not_found', 'save_user：我封鎖對方 → 404');
select is(tests.api_error(format('select public.api_save_user(%s)', tests.pid('t_bob'))), 'ok', 'save_user：收藏 bob');
select is(tests.api_error(format('select public.api_save_user(%s)', tests.pid('t_bob'))), 'ok', 'save_user：重複收藏也成功');
select is(tests.api_error(format('select public.api_save_user(%s)', tests.pid('t_carol'))), 'ok', 'save_user：收藏 carol');
select is(tests.q($q$select count(*) from public.saved_users s join public.profiles a on a.id = s.user_id where a.username = 't_alice'$q$), '2', 'save_user：不重複寫入');
select is(public.api_get_profile(tests.pid('t_bob')) ->> 'is_saved', 'true', 'get_profile：is_saved');
select tests.logout();
update public.saved_users set created_at = '2026-01-01 10:00:00' where user_id = tests.pid('t_alice') and target_id = tests.pid('t_bob');
update public.saved_users set created_at = '2026-01-02 10:00:00' where user_id = tests.pid('t_alice') and target_id = tests.pid('t_carol');
select tests.login_as(tests.pid('t_alice'));
select is(
  (select array_agg((e ->> 'id')::bigint order by o) from jsonb_array_elements(public.api_list_saved_users()) with ordinality t(e, o)),
  array[tests.pid('t_carol'), tests.pid('t_bob')], 'list_saved_users：收藏時間新→舊');
select is(
  tests.keys(public.api_list_saved_users() -> 0),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade',
    'have_tags','want_tags','trait_tags','need_tags','collab_modes','time_slots','match','is_saved','connection_status']),
  'list_saved_users：UserCard 的 key');
select is(public.api_list_saved_users() -> 0 ->> 'is_saved', 'true', 'list_saved_users：is_saved=true');
select is(tests.api_error(format('select public.api_unsave_user(%s)', tests.pid('t_carol'))), 'ok', 'unsave_user：取消收藏');
select is(tests.api_error(format('select public.api_unsave_user(%s)', tests.pid('t_carol'))), 'ok', 'unsave_user：重複取消也成功');
select is(jsonb_array_length(public.api_list_saved_users()), 1, 'unsave_user：列表只剩 1 筆');
select tests.login_as(tests.pid('t_bob'));
select is(public.api_list_saved_users(), '[]'::jsonb, 'list_saved_users：只看得到自己的收藏');
select tests.logout();

-- ============================================================
-- 7. 封鎖
-- ============================================================
-- 準備：carol 收藏 alice、alice 收藏 carol；carol 對 alice 有 pending 邀請（上面已建立）
insert into public.saved_users (user_id, target_id) values (tests.pid('t_carol'), tests.pid('t_alice')), (tests.pid('t_alice'), tests.pid('t_carol'));
select tests.login_as(tests.pid('t_alice'));
select is(tests.api_error(format('select public.api_block_user(%s)', tests.pid('t_alice'))), '400:cannot_block_self', 'block_user：自己 → 400 cannot_block_self');
select is(tests.api_error('select public.api_block_user(999999)'), '404:user_not_found', 'block_user：不存在 → 404');
select is(tests.api_error(format('select public.api_block_user(%s)', tests.pid('t_inactive'))), '404:user_not_found', 'block_user：停用者 → 404');
select is(tests.api_error(format('select public.api_block_user(%s)', tests.pid('t_carol'))), 'ok', 'block_user：封鎖 carol');
select is(tests.api_error(format('select public.api_block_user(%s)', tests.pid('t_carol'))), 'ok', 'block_user：重複封鎖也成功');
select is(tests.q($q$select count(*) from public.blocks k join public.profiles a on a.id = k.blocker_id join public.profiles b on b.id = k.blocked_id where a.username = 't_alice' and b.username = 't_carol'$q$), '1', 'block_user：不重複寫入');
select is(
  tests.q($q$select i.status || ':' || (i.responded_at is not null)::text from public.invitations i join public.profiles a on a.id = i.sender_id join public.profiles b on b.id = i.receiver_id where a.username = 't_carol' and b.username = 't_alice'$q$),
  'cancelled:true', 'block_user：pending 邀請被取消並記錄 responded_at');
select is(
  tests.q($q$select count(*) from public.saved_users s join public.profiles a on a.username = 't_alice' join public.profiles b on b.username = 't_carol' where (s.user_id = a.id and s.target_id = b.id) or (s.user_id = b.id and s.target_id = a.id)$q$),
  '0', 'block_user：雙方互相收藏都被移除');
select is(tests.api_error(format('select public.api_save_user(%s)', tests.pid('t_carol'))), '404:user_not_found', '封鎖後不能收藏對方');

-- 連帶刪除連結（bob）
select is(tests.api_error(format('select public.api_block_user(%s)', tests.pid('t_bob'))), 'ok', 'block_user：封鎖已連結的 bob');
select is(
  tests.q($q$select count(*) from public.connections c join public.profiles a on a.username = 't_alice' join public.profiles b on b.username = 't_bob' where c.user_a_id = least(a.id, b.id) and c.user_b_id = greatest(a.id, b.id)$q$),
  '0', 'block_user：連結被刪除');
select is(
  tests.q($q$select i.status from public.invitations i join public.profiles a on a.id = i.sender_id join public.profiles b on b.id = i.receiver_id where a.username = 't_alice' and b.username = 't_bob'$q$),
  'accepted', 'block_user：非 pending 的邀請不受影響');
select is(
  tests.q($q$select count(*) from public.saved_users s join public.profiles a on a.username = 't_alice' join public.profiles b on b.username = 't_bob' where s.user_id = a.id and s.target_id = b.id$q$),
  '0', 'block_user：我對 bob 的收藏被移除');
select is(
  tests.q($q$select count(*) from public.saved_users s join public.profiles a on a.id = s.user_id where a.username = 't_bob'$q$), '0', 'block_user：不影響他人的其他資料');

-- list_blocks：新→舊
select tests.logout();
update public.blocks set created_at = '2026-02-01 10:00:00' where blocker_id = tests.pid('t_alice') and blocked_id = tests.pid('t_carol');
update public.blocks set created_at = '2026-03-01 10:00:00' where blocker_id = tests.pid('t_alice') and blocked_id = tests.pid('t_bob');
update public.blocks set created_at = '2026-01-01 10:00:00' where blocker_id = tests.pid('t_alice') and blocked_id = tests.pid('t_erin');
select tests.login_as(tests.pid('t_alice'));
select is(
  (select array_agg((e ->> 'id')::bigint order by o) from jsonb_array_elements(public.api_list_blocks()) with ordinality t(e, o)),
  array[tests.pid('t_bob'), tests.pid('t_carol'), tests.pid('t_erin')], 'list_blocks：封鎖時間新→舊');
select is(
  tests.keys(public.api_list_blocks() -> 0), tests.sorted(array['id','username','nickname','avatar_url','school','department','grade']), 'list_blocks：UserSummary');
select tests.login_as(tests.pid('t_carol'));
select is(public.api_list_blocks(), '[]'::jsonb, 'list_blocks：被封鎖者看不到封鎖紀錄');
select is(tests.api_error(format('select public.api_get_profile(%s)', tests.pid('t_alice'))), '404:user_not_found', 'get_profile：被封鎖者看不到封鎖者');
select tests.login_as(tests.pid('t_alice'));
select is(tests.api_error(format('select public.api_unblock_user(%s)', tests.pid('t_erin'))), 'ok', 'unblock_user：解除封鎖');
select is(tests.api_error(format('select public.api_unblock_user(%s)', tests.pid('t_erin'))), 'ok', 'unblock_user：重複解除也成功');
select is(jsonb_array_length(public.api_list_blocks()), 2, 'unblock_user：列表少一筆');
select is(public.api_get_profile(tests.pid('t_erin')) ->> 'is_blocked_by_me', 'false', 'unblock_user：is_blocked_by_me=false');
select is(tests.api_error(format('select public.api_save_user(%s)', tests.pid('t_erin'))), 'ok', 'unblock_user：解除後可以收藏');
select tests.logout();

-- ============================================================
-- 8. 檢舉
-- ============================================================
select tests.login_as(tests.pid('t_spammer'));
select is(tests.api_error(format('select public.api_report_user(%L::jsonb)', jsonb_build_object('target_user_id', tests.pid('t_bob'), 'reason', 'nope'))), '422:validation_error', 'report_user：reason 不合法');
select is(tests.api_error(format('select public.api_report_user(%L::jsonb)', jsonb_build_object('target_user_id', tests.pid('t_spammer'), 'reason', 'spam'))), '400:cannot_report_self', 'report_user：自己 → 400 cannot_report_self');
select is(tests.api_error($$select public.api_report_user('{"target_user_id":999999,"reason":"spam"}'::jsonb)$$), '404:user_not_found', 'report_user：不存在 → 404');
select is(tests.api_error(format('select public.api_report_user(%L::jsonb)', jsonb_build_object('target_user_id', tests.pid('t_inactive'), 'reason', 'spam'))), '404:user_not_found', 'report_user：停用者 → 404');
select is(tests.api_error($$select public.api_report_user('{"reason":"spam"}'::jsonb)$$), '422:validation_error', 'report_user：缺 target_user_id');
select is(tests.api_error(format('select public.api_report_user(%L::jsonb)', jsonb_build_object('target_user_id', tests.pid('t_bob'), 'reason', 'spam', 'detail', repeat('a', 2001)))), '422:validation_error', 'report_user：detail 超過 2000 字');
select is(
  public.api_report_user(jsonb_build_object('target_user_id', tests.pid('t_bob'), 'reason', 'harassment', 'detail', '  很兇  ')) - 'id',
  '{}'::jsonb, 'report_user：回傳 {id}');
select is(
  tests.q($q$select r.reason || '|' || r.detail || '|' || r.status || '|' || (a.username = 't_spammer')::text from public.reports r join public.profiles a on a.id = r.reporter_id join public.profiles b on b.id = r.target_user_id where b.username = 't_bob'$q$),
  'harassment|很兇|open|true', 'report_user：存檔（detail 去空白、status=open）');
select is(
  public.api_report_user(jsonb_build_object('target_user_id', tests.pid('t_bob'), 'reason', 'spam')) ->> 'id' is not null, true, 'report_user：不給 detail 也可以');
select is(
  tests.q($q$select r.detail from public.reports r join public.profiles b on b.id = r.target_user_id where b.username = 't_bob' and r.reason = 'spam'$q$), '', 'report_user：detail 預設空字串');
-- 目前已 2 筆；再 18 筆成功，第 21 次 → 429
select count(public.api_report_user(jsonb_build_object('target_user_id', tests.pid('t_bob'), 'reason', 'spam'))) from generate_series(1, 18);
select is(
  tests.api_error(format('select public.api_report_user(%L::jsonb)', jsonb_build_object('target_user_id', tests.pid('t_bob'), 'reason', 'spam'))),
  '429:rate_limited', 'report_user：第 21 次 → 429 rate_limited');
select is(tests.q($q$select count(*) from public.reports r join public.profiles a on a.id = r.reporter_id where a.username = 't_spammer'$q$), '20', 'report_user：被限流的不寫入');
select tests.logout();

-- ============================================================
-- 9. Badge
-- ============================================================
-- 重新建立 alice–bob 連結（上面封鎖時被刪），再解除封鎖
delete from public.blocks where blocker_id = tests.pid('t_alice') and blocked_id = tests.pid('t_bob');
insert into public.connections (user_a_id, user_b_id, purpose)
  values (least(tests.pid('t_alice'), tests.pid('t_bob')), greatest(tests.pid('t_alice'), tests.pid('t_bob')), 'skill');
insert into public.connections (user_a_id, user_b_id, purpose)
  values (least(tests.pid('t_alice'), tests.pid('t_dave')), greatest(tests.pid('t_alice'), tests.pid('t_dave')), 'skill');

select tests.login_as(tests.pid('t_alice'));
select is(tests.api_error(format('select public.api_give_badge(%s, %L::jsonb)', tests.pid('t_bob'), '{"badge_type":"nope"}')), '422:validation_error', 'give_badge：badge_type 不合法');
select is(tests.api_error(format('select public.api_give_badge(%s, %L::jsonb)', tests.pid('t_alice'), '{"badge_type":"reliable"}')), '400:cannot_badge_self', 'give_badge：自己 → 400 cannot_badge_self');
select is(tests.api_error('select public.api_give_badge(999999, ''{"badge_type":"reliable"}''::jsonb)'), '404:user_not_found', 'give_badge：不存在 → 404');
select is(tests.api_error(format('select public.api_give_badge(%s, %L::jsonb)', tests.pid('t_dave'), '{"badge_type":"reliable"}')), '403:blocked', 'give_badge：對方封鎖我 → 403 blocked');
select is(tests.api_error(format('select public.api_give_badge(%s, %L::jsonb)', tests.pid('t_carol'), '{"badge_type":"reliable"}')), '403:blocked', 'give_badge：我封鎖對方 → 403 blocked');
select is(tests.api_error(format('select public.api_give_badge(%s, %L::jsonb)', tests.pid('t_erin'), '{"badge_type":"reliable"}')), '403:not_connected', 'give_badge：未連結 → 403 not_connected');
select is(
  public.api_give_badge(tests.pid('t_bob'), '{"badge_type":"reliable"}'::jsonb),
  '[{"badge_type":"reliable","label":"準時可靠","count":1,"given_by_me":true},{"badge_type":"leader","label":"帶隊能力","count":1,"given_by_me":false}]'::jsonb,
  'give_badge：回傳對方更新後的 BadgeSummary[]（順序同 BADGE_META）');
select is(
  tests.keys(public.api_give_badge(tests.pid('t_bob'), '{"badge_type":"creative"}'::jsonb) -> 0),
  tests.sorted(array['badge_type','label','count','given_by_me']), 'give_badge：BadgeSummary 的 key');
select is(tests.api_error(format('select public.api_give_badge(%s, %L::jsonb)', tests.pid('t_bob'), '{"badge_type":"reliable"}')), '409:badge_already_given', 'give_badge：重複 → 409 badge_already_given');
select is(
  public.api_get_profile(tests.pid('t_bob')) ->> 'badge_count' is null, true, 'profile 沒有頂層 badge_count');
select is(public.api_get_profile(tests.pid('t_bob')) -> 'stats' ->> 'badge_count', '3', 'get_profile：stats.badge_count');

-- bob 的角度：收到的 badge
select tests.logout();
update public.badges set created_at = '2026-01-01 10:00:00' where receiver_id = tests.pid('t_bob') and badge_type = 'leader';
update public.badges set created_at = '2026-01-03 10:00:00' where receiver_id = tests.pid('t_bob') and badge_type = 'reliable';
update public.badges set created_at = '2026-01-03 10:00:00' where receiver_id = tests.pid('t_bob') and badge_type = 'creative';
create temp table t4_badges as
  select (select b.id from public.badges b where b.receiver_id = tests.pid('t_bob') and b.badge_type = 'reliable') as reliable_id,
         (select b.id from public.badges b where b.receiver_id = tests.pid('t_bob') and b.badge_type = 'leader') as leader_id;
grant select on t4_badges to authenticated;
select tests.login_as(tests.pid('t_bob'));
select is(
  (select array_agg(e ->> 'badge_type' order by o) from jsonb_array_elements(public.api_list_my_badges()) with ordinality t(e, o)),
  array['creative', 'reliable', 'leader'], 'list_my_badges：新→舊，同時間依 id 遞減');
select is(
  tests.keys(public.api_list_my_badges() -> 0), tests.sorted(array['id','badge_type','label','giver','created_at','hidden']), 'list_my_badges：MyBadge 的 key');
select is(
  tests.keys(public.api_list_my_badges() -> 0 -> 'giver'), tests.sorted(array['id','username','nickname','avatar_url','school','department','grade']), 'list_my_badges：giver 是 UserSummary');
select is(public.api_list_my_badges() -> 1 ->> 'label', '準時可靠', 'list_my_badges：label');
select is(public.api_list_my_badges() -> 1 ->> 'created_at', '2026-01-03T10:00:00', 'list_my_badges：created_at 格式');


-- 隱藏：alice 看 bob 的 profile 不再包含，stats 變少；alice 仍不能重送
select is(tests.api_error(format('select public.api_hide_my_badge(%s)', (select reliable_id from t4_badges))), 'ok', 'hide_my_badge：隱藏');
select is(public.api_list_my_badges() -> 1 ->> 'hidden', 'true', 'list_my_badges：含 hidden（hidden=true）');
select is(jsonb_array_length(public.api_list_my_badges()), 3, 'list_my_badges：隱藏的仍列出');
select tests.login_as(tests.pid('t_alice'));
select is(
  (select array_agg(e ->> 'badge_type' order by o) from jsonb_array_elements(public.api_get_profile(tests.pid('t_bob')) -> 'badges') with ordinality t(e, o)),
  array['leader', 'creative'], 'get_profile：隱藏的 badge 不計入彙總（count=0 的類型整個省略，含 given_by_me）');
select is(public.api_get_profile(tests.pid('t_bob')) -> 'stats' ->> 'badge_count', '2', 'get_profile：隱藏的 badge 不計入 stats.badge_count');
select is(tests.api_error(format('select public.api_give_badge(%s, %L::jsonb)', tests.pid('t_bob'), '{"badge_type":"reliable"}')), '409:badge_already_given', 'give_badge：已被隱藏的類型仍不能重送');
select is(tests.api_error(format('select public.api_hide_my_badge(%s)', (select leader_id from t4_badges))), '404:not_found', 'hide_my_badge：別人的 badge → 404 not_found');
select is(tests.api_error(format('select public.api_restore_my_badge(%s)', (select leader_id from t4_badges))), '404:not_found', 'restore_my_badge：別人的 badge → 404 not_found');
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error('select public.api_hide_my_badge(999999)'), '404:not_found', 'hide_my_badge：不存在 → 404');
select is(tests.api_error(format('select public.api_restore_my_badge(%s)', (select reliable_id from t4_badges))), 'ok', 'restore_my_badge：恢復');
select is(public.api_list_my_badges() -> 1 ->> 'hidden', 'false', 'restore_my_badge：hidden=false');
select tests.login_as(tests.pid('t_alice'));
select is(public.api_get_profile(tests.pid('t_bob')) -> 'stats' ->> 'badge_count', '3', 'restore_my_badge：stats.badge_count 回來');

-- 收回
select is(tests.api_error(format('select public.api_withdraw_badge(%s, %L)', tests.pid('t_bob'), 'humorous')), '404:not_found', 'withdraw_badge：沒送過 → 404 not_found');
select is(tests.api_error(format('select public.api_withdraw_badge(%s, %L)', tests.pid('t_bob'), 'leader')), '404:not_found', 'withdraw_badge：別人送的 → 404');
select is(tests.api_error(format('select public.api_withdraw_badge(%s, %L)', tests.pid('t_bob'), 'reliable')), 'ok', 'withdraw_badge：收回自己送的');
select is(tests.api_error(format('select public.api_withdraw_badge(%s, %L)', tests.pid('t_bob'), 'reliable')), '404:not_found', 'withdraw_badge：再收回 → 404');
select is(tests.api_error(format('select public.api_give_badge(%s, %L::jsonb)', tests.pid('t_bob'), '{"badge_type":"reliable"}')), 'ok', 'withdraw_badge：收回後可以重送');
select tests.logout();

-- 標籤建立 rate limit（add／update 共用，60/小時）
select tests.logout();
select tests.create_user('t_tagrl');
select tests.login_as(tests.pid('t_tagrl'));
select set_config('t.tagrl_id', public.api_add_my_tag('{"name":"rl_seed","category":"skill","kind":"have"}'::jsonb) ->> 'id', true);
select tests.logout();
insert into app.rate_events (profile_id, key) select tests.pid('t_tagrl'), 'my_tag' from generate_series(1, 60);
select tests.login_as(tests.pid('t_tagrl'));
select is(tests.api_error($$select public.api_add_my_tag('{"name":"rl_more","category":"skill","kind":"have"}'::jsonb)$$), '429:rate_limited', 'add_my_tag：每小時 60 次，超過 → 429');
select is(tests.api_error(format($$select public.api_update_my_tag(%s, '{"name":"rl_renamed"}'::jsonb)$$, current_setting('t.tagrl_id'))), '429:rate_limited', 'update_my_tag：改名（建立標籤）超過每小時 60 次 → 429');
select is(tests.api_error(format($$select public.api_update_my_tag(%s, '{"note":"n"}'::jsonb)$$, current_setting('t.tagrl_id'))), 'ok', 'update_my_tag：只改 note 不建立標籤，不受 rate limit');
select tests.logout();

select * from finish();
rollback;
