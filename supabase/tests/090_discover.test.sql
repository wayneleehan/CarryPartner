-- T11：discover（api_match_candidates、api_search、api_get_topic_stats、api_get_public_peers）
-- 不依賴 seed；fixture 的 username 一律以 t_ 開頭。行為對照 mock/handlers/discover.ts。
begin;
select plan(120);

delete from app.dev_flags;
-- 本檔的計數與候選集斷言假設資料庫只有 t_ 使用者：交易內清掉 seed 的 profiles（連帶貼文、社群等），隨 rollback 還原。
delete from public.profiles where username not like 't\_%';

select tests.create_user('t_me',  jsonb_build_object('school', '政大', 'department', '企管', 'grade', '大三'));
select tests.create_user('t_a',   jsonb_build_object('school', '政大', 'department', '資管', 'grade', '大二', 'bio', 'Loves HIKING'));
select tests.create_user('t_b',   jsonb_build_object('school', '台大', 'department', '經濟', 'grade', '大三'));
select tests.create_user('t_c',   jsonb_build_object('school', '政大', 'department', '企管', 'grade', '大三'));
select tests.create_user('t_d',   jsonb_build_object('school', '政大', 'department', '企管', 'grade', '大三'));
select tests.create_user('t_e',   jsonb_build_object('school', '政大', 'department', '企管', 'grade', '大三'));
select tests.create_user('t_f',   jsonb_build_object('school', '政大', 'department', '企管', 'grade', '大三'));
select tests.create_user('t_g',   jsonb_build_object('school', '政大', 'department', '企管', 'grade', '大三'));
select tests.create_user('t_h',   jsonb_build_object('school', '政大', 'department', '企管', 'grade', '大三', 'is_active', false));
select tests.create_user('t_i',   jsonb_build_object('school', '政大', 'department', '企管', 'grade', '大四'));

-- 以 postgres 身分執行 fixture SQL（authenticated 對表零權限）；測試 helper 隨 rollback 消失。
create function tests.t11_x(p_sql text) returns void
language plpgsql security definer set search_path = '' as $$
begin execute p_sql; end $$;
create function tests.t11_tag(p_user text, p_kind text, p_cat text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid bigint := tests.pid(p_user);
begin
  insert into public.user_tags (user_id, tag_id, kind) values (v_uid, app.resolve_tag(p_cat, p_name, v_uid), p_kind);
end $$;
-- 取出 items 的 card.id（候選集依 id 遞減）
create function tests.t11_ids(p jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(i -> 'card' ->> 'username' order by o), '{}'::text[])
  from jsonb_array_elements(p -> 'items') with ordinality t(i, o)
$$;
create function tests.t11_q(p_user text, p_query jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform tests.login_as(tests.pid(p_user));
  return public.api_match_candidates(p_query);
end $$;
create function tests.t11_active() returns table (id bigint)
language sql stable security definer set search_path = '' as $$ select id from public.profiles where is_active $$;
grant execute on function tests.t11_active() to anon, authenticated;
grant execute on function tests.t11_x(text), tests.t11_tag(text, text, text, text), tests.t11_ids(jsonb), tests.t11_q(text, jsonb) to anon, authenticated;

-- ---------- tags ----------
select tests.t11_tag('t_me', 'have', 'course', '經濟學');
select tests.t11_tag('t_me', 'want', 'skill', 'Python');
select tests.t11_tag('t_a', 'have', 'skill', 'Python');
select tests.t11_tag('t_a', 'have', 'course', '微積分');
select tests.t11_tag('t_a', 'have', 'trait', '愛笑');
select tests.t11_tag('t_a', 'have', 'sport', '登山');
select tests.t11_tag('t_a', 'want', 'language', 'English');
select tests.t11_tag('t_a', 'want', 'need', '專案合作');
select tests.t11_tag('t_b', 'have', 'interest', '攝影');
select tests.t11_tag('t_b', 'want', 'course', '經濟學');
select tests.t11_tag('t_b', 'want', 'need', '找分組組員');
select tests.t11_tag('t_b', 'want', 'need', '練習口說');
select tests.t11_tag('t_c', 'have', 'language', '日文');
select tests.t11_tag('t_i', 'have', 'course', '經濟學');
select tests.t11_tag('t_i', 'want', 'skill', 'Python');
select tests.t11_tag('t_h', 'have', 'skill', 'Python');
select tests.t11_tag('t_f', 'have', 'skill', 'Python');
select tests.t11_tag('t_g', 'have', 'skill', 'Python');
select tests.t11_tag('t_d', 'have', 'skill', 'Python');
select tests.t11_tag('t_e', 'have', 'skill', 'Python');

select tests.t11_x($$
  update public.profiles set collab_modes = '{online}', time_slots = '{weekday_night}' where username = 't_a';
  update public.profiles set collab_modes = '{offline,group}', time_slots = '{flexible}' where username = 't_b';
  update public.profiles set time_slots = '{weekend_day}' where username = 't_c';
  update public.profiles set created_at = '2026-01-01 10:00:00' where username = 't_a';
  update public.profiles set created_at = '2026-03-01 10:00:00' where username = 't_b';
$$);
-- 關係：c 已連結；d 我送出 pending；e 對方送出 pending；f 我封鎖；g 封鎖我
select tests.t11_x(format($$
  insert into public.connections (user_a_id, user_b_id, purpose) values (%1$s, %2$s, 'other');
  insert into public.invitations (sender_id, receiver_id, purpose, status) values (%1$s, %3$s, 'other', 'pending');
  insert into public.invitations (sender_id, receiver_id, purpose, status) values (%4$s, %1$s, 'other', 'pending');
  insert into public.invitations (sender_id, receiver_id, purpose, status) values (%1$s, %5$s, 'other', 'declined');
  insert into public.blocks (blocker_id, blocked_id) values (%1$s, %6$s);
  insert into public.blocks (blocker_id, blocked_id) values (%7$s, %1$s);
$$, tests.pid('t_me'), tests.pid('t_c'), tests.pid('t_d'), tests.pid('t_e'), tests.pid('t_i'), tests.pid('t_f'), tests.pid('t_g')));

-- ============================================================
-- 1. 簽章與權限
-- ============================================================
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('api_match_candidates','api_search','api_get_topic_stats','api_get_public_peers')
      and p.prosecdef and p.proconfig @> array['search_path=""']
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')),
  4, '4 支 api_* 都是 security definer、search_path 為空、只有 authenticated 可執行');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname in ('topic_user_match','user_has_tag')
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  0, 'app 內部 helper 不開放給 anon／authenticated');

select tests.login_anon();
select is(tests.api_error($$select public.api_match_candidates('{"purpose":"search"}')$$), '42501:permission denied for function api_match_candidates', 'anon 不能呼叫 api_match_candidates');
select is(tests.api_error($$select public.api_search('{"q":"a"}')$$), '42501:permission denied for function api_search', 'anon 不能呼叫 api_search');
select is(tests.api_error($$select public.api_get_topic_stats()$$), '42501:permission denied for function api_get_topic_stats', 'anon 不能呼叫 api_get_topic_stats');
select is(tests.api_error($$select public.api_get_public_peers(5)$$), '42501:permission denied for function api_get_public_peers', 'anon 不能呼叫 api_get_public_peers');
select tests.logout();
select is(tests.api_error($$select public.api_match_candidates('{"purpose":"search"}')$$), '401:unauthorized', '未登入 → 401（match_candidates）');
select is(tests.api_error($$select public.api_search('{"q":"a"}')$$), '401:unauthorized', '未登入 → 401（search）');

-- ============================================================
-- 2. api_match_candidates：形狀
-- ============================================================
select tests.login_as(tests.pid('t_me'));
create temp table r1 as select public.api_match_candidates('{"purpose":"search"}') as j;
grant all on r1 to authenticated;
select is(tests.keys((select j from r1)), array['items','me'], '回傳 key＝{me, items}');
select is(tests.keys((select j -> 'items' -> 0 from r1)), array['card','completed','created_at'], 'item key＝{card, completed, created_at}');
select is(tests.keys((select j -> 'items' -> 0 -> 'card' from r1)),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade','have_tags','want_tags','trait_tags','need_tags','collab_modes','time_slots','match','is_saved','connection_status']),
  'card 是 16 個 key 的 UserCard');
select is((select j -> 'me' ->> 'id' from r1), tests.pid('t_me')::text, 'me 是自己的卡片');
select is((select j -> 'me' ->> 'connection_status' from r1), 'self', 'me.connection_status＝self');
select is(tests.keys((select j -> 'me' from r1)), tests.keys((select j -> 'items' -> 0 -> 'card' from r1)), 'me 與 item.card 同形');
select is(tests.t11_ids((select j from r1)), array['t_i','t_e','t_d','t_c','t_b','t_a'], 'search：排除自己、停用者、雙向封鎖；不排除已連結與 pending；id 遞減');
select is((select jsonb_typeof(j -> 'items' -> 0 -> 'completed') from r1), 'boolean', 'completed 是 boolean');
select is((select (j -> 'items' -> 0 ->> 'created_at') ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$' from r1), true, 'created_at 為 YYYY-MM-DDTHH:MM:SS');
select is((select (e -> 'card' -> 'match') from r1, jsonb_array_elements(j -> 'items') e limit 1), 'null'::jsonb, 'card.match 為 null（由 client 計分）');
select is((select (e -> 'card' ->> 'connection_status') from r1, jsonb_array_elements(j -> 'items') e where e -> 'card' ->> 'username' = 't_c'), 'connected', '卡片 connection_status＝connected');
select is((select (e -> 'card' ->> 'connection_status') from r1, jsonb_array_elements(j -> 'items') e where e -> 'card' ->> 'username' = 't_d'), 'pending_sent', '卡片 connection_status＝pending_sent');
select is((select (e -> 'card' ->> 'connection_status') from r1, jsonb_array_elements(j -> 'items') e where e -> 'card' ->> 'username' = 't_e'), 'pending_received', '卡片 connection_status＝pending_received');
select is((select (e ->> 'completed')::boolean from r1, jsonb_array_elements(j -> 'items') e where e -> 'card' ->> 'username' = 't_a'), true, 't_a profile 已完成');
select is((select (e ->> 'completed')::boolean from r1, jsonb_array_elements(j -> 'items') e where e -> 'card' ->> 'username' = 't_c'), false, 't_c 缺 want → 未完成');
select is((select e -> 'card' -> 'trait_tags' -> 0 ->> 'name' from r1, jsonb_array_elements(j -> 'items') e where e -> 'card' ->> 'username' = 't_a'), '愛笑', 'trait 標籤在 trait_tags');
select is((select tests.tag_names(e -> 'card' -> 'need_tags') from r1, jsonb_array_elements(j -> 'items') e where e -> 'card' ->> 'username' = 't_a'), array['專案合作'], 'need 標籤在 need_tags');

-- ============================================================
-- 3. purpose
-- ============================================================
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"recommend"}')), array['t_i','t_b','t_a'], 'recommend：另外排除已連結與任一方向 pending（declined 不算）');
select is(tests.api_error($$select public.api_match_candidates('{}')$$), '422:validation_error', '缺 purpose → 422');
select is(tests.api_error($$select public.api_match_candidates('{"purpose":"x"}')$$), '422:validation_error', '不認得的 purpose → 422');
select is(tests.api_error($$select public.api_match_candidates('[]')$$), '422:validation_error', 'p_query 不是物件 → 422');
select is(tests.api_error($$select public.api_match_candidates(null)$$), '422:validation_error', 'p_query 為 null → 422');

-- 封鎖是雙向的：從 t_f（被我封鎖）與 t_g（封鎖我）看過去，也看不到我
select is(tests.t11_ids(tests.t11_q('t_f', '{"purpose":"search"}')) @> array['t_me'], false, '被我封鎖者看不到我');
select is(tests.t11_ids(tests.t11_q('t_g', '{"purpose":"search"}')) @> array['t_me'], false, '封鎖我的人看不到我');
select is(tests.t11_ids(tests.t11_q('t_g', '{"purpose":"recommend"}')) @> array['t_me'], false, '封鎖我的人推薦也看不到我');
-- 停用者自己呼叫：require_me 擋下
select is(tests.api_error($$select tests.t11_q('t_h', '{"purpose":"search"}')$$), '401:unauthorized', '停用帳號 → 401');

-- ============================================================
-- 4. 篩選欄位（search 模式）
-- ============================================================
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","q":"python"}')), array['t_i','t_e','t_d','t_a'], 'q 比對標籤名稱（忽略大小寫）');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","q":"  HIKING "}')), array['t_a'], 'q 比對 bio（trim、忽略大小寫）');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","q":"t_b"}')), array['t_b'], 'q 比對 username');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","q":"台大"}')), array['t_b'], 'q 比對 school');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","q":"資管"}')), array['t_a'], 'q 比對 department');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","q":"nickname-none"}')), '{}'::text[], 'q 沒有命中 → 空');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","q":"%"}')), '{}'::text[], 'q 中的 % 不是萬用字元');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","q":"_"}')), array['t_i','t_e','t_d','t_c','t_b','t_a'], 'q 的 _ 只比對底線字元（username 皆含底線）');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","q":""}')), array['t_i','t_e','t_d','t_c','t_b','t_a'], '空白 q 視為沒給');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","course":"微積分"}')), array['t_a'], 'course：have 的 course 標籤');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","course":"經濟學"}')), array['t_i'], 'course：只看 have（t_b 的是 want）');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","skill":" python "}')), array['t_e','t_d','t_a'], 'skill：have 的 skill 標籤（trim、忽略大小寫）；t_i 的 Python 是 want');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","interest":"登山"}')), array['t_a'], 'interest：sport 也算');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","interest":"攝影"}')), array['t_b'], 'interest：interest 類別');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","language":"English"}')), '{}'::text[], 'language：只看 have（t_a 的 English 是 want）');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","language":"日文"}')), array['t_c'], 'language：have');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","need":"專案合作"}')), array['t_a'], 'need：need 類別（kind 不限）');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","need":"愛笑"}')), '{}'::text[], 'need：trait 不算');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","school":"台"}')), array['t_b'], 'school：包含比對');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","department":"資"}')), array['t_a'], 'department：包含比對');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","grade":"大四"}')), array['t_i'], 'grade：相等');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","mode":"group"}')), array['t_b'], 'mode：collab_modes 包含');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","slot":"weekday_night"}')), array['t_b','t_a'], 'slot：含該時段，或對方含 flexible');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","slot":"flexible"}')), array['t_b'], 'slot=flexible：只比對 flexible');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","slot":"weekend_day"}')), array['t_c','t_b'], 'slot：weekend_day＋flexible');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","topic":"course"}')), array['t_i','t_a'], 'topic=course：have 的 course');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","topic":"language"}')), array['t_c','t_a'], 'topic=language：have 或 want 皆可');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","topic":"skill"}')), array['t_e','t_d','t_a'], 'topic=skill：have 的 skill');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","topic":"interest"}')), array['t_b','t_a'], 'topic=interest：interest 或 sport 的 have');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","topic":"project"}')), array['t_b','t_a'], 'topic=project：need 標籤為「專案合作」「找分組組員」');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","topic":"unknown"}')), '{}'::text[], '不認得的 topic → 無結果（同 mock）');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","school":"政大","grade":"大三","skill":"Python"}')), array['t_e','t_d'], '多個篩選以 AND 組合');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"recommend","skill":"Python"}')), array['t_a'], 'recommend 也套用篩選，且仍排除已連結與 pending');
select is(tests.t11_ids(tests.t11_q('t_me', '{"purpose":"search","course":"經濟學","sort":"newest","page":2,"page_size":1}')), array['t_i'], '帶 sort／page／page_size 不影響 SQL（由 client 處理）');

-- 他人視角：封鎖過濾以呼叫者為準
select is(tests.t11_ids(tests.t11_q('t_a', '{"purpose":"search"}')), array['t_i','t_g','t_f','t_e','t_d','t_c','t_b','t_me'], 't_a 看得到 t_f／t_g（沒有封鎖 t_a），但看不到停用者與自己');

-- ============================================================
-- 5. api_get_topic_stats
-- ============================================================
select tests.t11_x(format($$
  insert into public.posts (author_id, category, subcategory, title, body) values
    (%1$s, 'course', '課程問題', 'P course', 'B'),
    (%1$s, 'language', '語言交換', 'P lang', 'B'),
    (%1$s, 'interest', '運動', 'P interest', 'B'),
    (%1$s, 'recruit', '專案', 'P recruit', 'B'),
    (%1$s, 'course', '課程問題', 'P course w skill', 'B');
  insert into public.post_tags (post_id, tag_id)
    select p.id, app.resolve_tag('skill', 'Python', %1$s) from public.posts p where p.title in ('P course w skill', 'P recruit');
$$, tests.pid('t_b')));
select tests.login_as(tests.pid('t_me'));
create temp table r2 as select public.api_get_topic_stats() as j;
grant all on r2 to authenticated;
select is((select jsonb_array_length(j) from r2), 5, '5 個主題');
select is((select array_agg(e ->> 'topic' order by o) from r2, jsonb_array_elements(j) with ordinality t(e, o)), array['course','language','skill','interest','project'], '順序同 EXPLORE_TOPICS');
select is((select tests.keys(j -> 0) from r2), array['people_count','post_count','topic'], 'TopicStat key');
select is((select array_agg((e ->> 'people_count')::int order by o) from r2, jsonb_array_elements(j) with ordinality t(e, o)), array[2, 2, 3, 2, 2], 'people_count 排除自己、停用者、封鎖者（含已連結與 pending 者）');
select is((select array_agg((e ->> 'post_count')::int order by o) from r2, jsonb_array_elements(j) with ordinality t(e, o)), array[2, 1, 2, 1, 1], 'post_count：category 或 skill 標籤');
select is(tests.api_error($$select public.api_get_topic_stats()$$), 'ok', 'topic_stats 可呼叫');

-- ============================================================
-- 6. api_search（貼文與社群）
-- ============================================================
select tests.t11_x(format($$
  update public.posts set created_at = '2026-01-01 00:00:00' where title = 'P course';
  update public.posts set created_at = '2026-03-01 00:00:00' where title = 'P course w skill';
  update public.posts set created_at = '2026-02-01 00:00:00', body = 'about FOO bar' where title = 'P lang';
  update public.posts set created_at = '2026-02-01 00:00:00', title = 'foo in title' where title = 'P interest';
  insert into public.communities (name, category, description, visibility, invite_code, creator_id) values
    ('Foo Club', 'skill', 'desc', 'public', 't11-c1', %1$s),
    ('Secret Foo', 'skill', 'desc', 'private', 't11-c2', %1$s),
    ('Desc match', 'skill', 'has foo inside', 'public', 't11-c3', %1$s),
    ('Tagged', 'skill', 'x', 'public', 't11-c4', %1$s),
    ('Other', 'skill', 'x', 'public', 't11-c5', %1$s);
  insert into public.community_members (community_id, user_id, role)
    select c.id, %1$s, 'owner' from public.communities c where c.invite_code like 't11-c%%';
  insert into public.community_members (community_id, user_id, role)
    select c.id, %2$s, 'member' from public.communities c where c.name = 'Desc match';
  insert into public.community_tags (community_id, tag_id)
    select c.id, app.resolve_tag('skill', 'Foosball', %1$s) from public.communities c where c.name = 'Tagged';
  insert into public.post_tags (post_id, tag_id)
    select p.id, app.resolve_tag('skill', 'FOO-tag', %1$s) from public.posts p where p.title = 'P course w skill';
$$, tests.pid('t_b'), tests.pid('t_c')));
select tests.login_as(tests.pid('t_me'));
create temp table r3 as select public.api_search('{"q":"  FOO "}') as j;
grant all on r3 to authenticated;
select is(tests.keys((select j from r3)), array['communities','communities_total','posts','posts_total'], 'api_search key 集合');
select is((select array_agg(e ->> 'title' order by o) from r3, jsonb_array_elements(j -> 'posts') with ordinality t(e, o)), array['P course w skill','foo in title','P lang'], '貼文：title／body／標籤名稱命中，created_at 新→舊再 id 遞減');
select is((select (j ->> 'posts_total')::int from r3), 3, 'posts_total');
select is((select array_agg(e ->> 'name' order by o) from r3, jsonb_array_elements(j -> 'communities') with ordinality t(e, o)), array['Desc match','Tagged','Secret Foo','Foo Club'], '社群：name／description／標籤命中（含私密），成員數遞減再 id 遞減');
select is((select (j ->> 'communities_total')::int from r3), 4, 'communities_total');
select is(tests.keys((select j -> 'posts' -> 0 from r3)), tests.sorted(array['id','author','category','subcategory','title','excerpt','need_type','mode','time_slots','headcount','recruit_status','image_url','tags','like_count','comment_count','liked_by_me','saved_by_me','created_at']), 'PostSummary 18 key');
select is(tests.keys((select j -> 'communities' -> 0 from r3)), tests.sorted(array['id','name','avatar_url','category','excerpt','visibility','member_count','max_members','tags','member_preview','my_role','my_request_status','created_at']), 'CommunitySummary key');
select is((select j -> 'communities' -> 2 ->> 'visibility' from r3), 'private', '私密社群只回簡介層級（summary）');
select is((select j -> 'communities' -> 2 ->> 'my_role' from r3), null, '非成員 my_role 為 null');
select is((select (public.api_search('{"q":"foo","limit":2}') ->> 'posts_total')::int), 3, 'limit 不影響 total');
select is((select jsonb_array_length(public.api_search('{"q":"foo","limit":2}') -> 'posts')), 2, 'limit 限制回傳筆數');
select is((select jsonb_array_length(public.api_search('{"q":"foo","limit":0}') -> 'posts')), 1, 'limit 夾下限 1');
select is((select jsonb_array_length(public.api_search('{"q":"foo","limit":999}') -> 'communities')), 4, 'limit 夾上限 20（未超過時不影響）');
select is((select jsonb_array_length(public.api_search('{"q":"foo"}') -> 'communities')), 4, '預設 limit 為 6');
select is((select j ->> 'posts_total' from (select public.api_search('{"q":"foo","type":"communities"}') j) x), '0', 'type=communities：posts 為空、total 0');
select is((select jsonb_array_length(j -> 'posts') from (select public.api_search('{"q":"foo","type":"communities"}') j) x), 0, 'type=communities：posts 陣列為空');
select is((select j ->> 'communities_total' from (select public.api_search('{"q":"foo","type":"posts"}') j) x), '0', 'type=posts：communities total 0');
select is((select j ->> 'communities_total' from (select public.api_search('{"q":"foo","type":"people"}') j) x), '0', 'type=people：communities total 0');
select is((select j ->> 'posts_total' from (select public.api_search('{"q":"foo","type":"people"}') j) x), '0', 'type=people：posts total 0');
select is((select j ->> 'posts_total' from (select public.api_search('{"q":"%"}') j) x), '0', 'q=% 不是萬用字元');
select is((select j ->> 'posts_total' from (select public.api_search('{"q":"_"}') j) x), '0', 'q=_ 不是萬用字元');
select is(tests.api_error($$select public.api_search('{"q":""}')$$), '422:validation_error', 'q 空 → 422');
select is(tests.api_error($$select public.api_search('{"q":"   "}')$$), '422:validation_error', 'q 全空白 → 422');
select is(tests.api_error($$select public.api_search('{}')$$), '422:validation_error', '沒有 q → 422');
select is(tests.api_error(format($$select public.api_search(jsonb_build_object('q', %L))$$, repeat('x', 51))), '422:validation_error', 'q 51 字 → 422');
select is(tests.api_error(format($$select public.api_search(jsonb_build_object('q', %L))$$, repeat('字', 50))), 'ok', 'q 50 個中文字 OK（以字元計）');
select is(tests.api_error($$select public.api_search('{"q":"foo","type":"people"}')$$), 'ok', 'type=people 合法');
select is(tests.api_error($$select public.api_search('{"q":"foo","type":"zzz"}')$$), '422:validation_error', '不認得的 type → 422');
select is(tests.api_error($$select public.api_search('{"q":"","type":"people"}')$$), '422:validation_error', 'type=people 時 q 仍要驗證');
select is(tests.api_error($$select public.api_search(null)$$), '422:validation_error', 'p_query 為 null → 422');

-- 論壇作者照常顯示：封鎖不過濾貼文
select tests.t11_x(format($$insert into public.blocks (blocker_id, blocked_id) values (%s, %s)$$, tests.pid('t_me'), tests.pid('t_b')));
select tests.login_as(tests.pid('t_me'));
select is((select (public.api_search('{"q":"foo"}') ->> 'posts_total')::int), 3, '封鎖不影響貼文搜尋（作者照常顯示）');

-- ============================================================
-- 7. api_get_public_peers
-- ============================================================
select tests.t11_x($$
  update public.profiles set created_at = '2026-05-01 00:00:00' where username = 't_a';
  update public.profiles set created_at = '2026-06-01 00:00:00' where username = 't_i';
  update public.profiles set created_at = '2025-01-01 00:00:00' where username = 't_me';
$$);
-- t_a 完成：school/department/grade + have + want。t_i 也完成。t_b 已完成。
select tests.login_as(tests.pid('t_c'));
create temp table r4 as select public.api_get_public_peers(null) as j;
grant all on r4 to authenticated;
select is(tests.keys((select j from r4)), array['peers','total_users'], 'PublicPeers key');
select is(tests.keys((select j -> 'peers' -> 0 from r4)), array['avatar_url','headline_tag','id','nickname'], 'PublicPeer key');
select is((select (j ->> 'total_users')::int from r4), (select count(*)::int from tests.t11_active()), 'total_users＝啟用者數（含自己與被封鎖者）') ;
select is((select array_agg(e ->> 'id' order by o) from r4, jsonb_array_elements(j -> 'peers') with ordinality t(e, o) where e ->> 'id' in (tests.pid('t_i')::text, tests.pid('t_a')::text, tests.pid('t_b')::text)),
  array[tests.pid('t_i')::text, tests.pid('t_a')::text, tests.pid('t_b')::text], '依 created_at 新→舊');
select is((select e ->> 'headline_tag' from r4, jsonb_array_elements(j -> 'peers') e where e ->> 'id' = tests.pid('t_a')::text), 'Python', 'headline_tag：第一個非 trait 的 have（依 user_tags.id）');
select is((select e ->> 'headline_tag' from r4, jsonb_array_elements(j -> 'peers') e where e ->> 'id' = tests.pid('t_b')::text), '攝影', 'headline_tag：另一位');
select is((select count(*)::int from r4, jsonb_array_elements(j -> 'peers') e where e ->> 'id' = tests.pid('t_h')::text), 0, '停用者不在 peers');
select is((select count(*)::int from r4, jsonb_array_elements(j -> 'peers') e where e ->> 'id' = tests.pid('t_c')::text), 0, 'profile 未完成者不在 peers');
select is((select count(*)::int from r4, jsonb_array_elements(j -> 'peers') e where e ->> 'id' = tests.pid('t_b')::text), 1, '被我封鎖者仍在公開 peers（不依賴 viewer）');
select is((select jsonb_array_length(public.api_get_public_peers(1) -> 'peers')), 1, 'limit=1');
select is((select jsonb_array_length(public.api_get_public_peers(0) -> 'peers')), 1, 'limit 夾下限 1');
select is((select jsonb_array_length(public.api_get_public_peers(9999) -> 'peers')) <= 60, true, 'limit 夾上限 60');
select is((select public.api_get_public_peers() -> 'peers' -> 0 ->> 'id'), tests.pid('t_i')::text, '省略 limit 用預設');
select is(tests.api_error($$select public.api_get_public_peers(5)$$), 'ok', 'limit 參數可帶');

select * from finish();
rollback;
