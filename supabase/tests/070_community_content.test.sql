-- T8：communityContent（公告、社群聊天、目標；14 支 RPC＋community.message 推播）
-- 不依賴 seed；fixture 的 username 一律以 t_ 開頭，社群 id 用 9001+ 避免與 seed 衝突。
begin;
select plan(138);

-- db reset 之後 seed.sql 會寫入 dev flag；這裡先清掉，確保測試不受 seed 影響（rollback 後 seed 原封不動）。
delete from app.dev_flags;

select tests.create_user('t_alice');
select tests.create_user('t_bob');
select tests.create_user('t_carol');
select tests.create_user('t_dave');
select tests.create_user('t_erin');

-- 暫存結果表（login_as 會對 pg_temp 重新授權，所以要在第一次 login 前建立）
create temp table r (k text primary key, v jsonb);

-- 9001 公開：alice owner、bob admin、carol member
-- 9002 私密：alice owner、bob admin、carol member、erin member
-- 9003 公開（聊天與排序用）：alice owner、carol member
-- dave 不屬於任何社群
insert into public.communities (id, name, category, description, visibility, invite_code, creator_id) values
  (9001, 't_pub',  'course', 'd', 'public',  't8pub00001',  tests.pid('t_alice')),
  (9002, 't_priv', 'course', 'd', 'private', 't8priv0001',  tests.pid('t_alice')),
  (9003, 't_chat', 'course', 'd', 'public',  't8chat0001',  tests.pid('t_alice'));
insert into public.community_members (community_id, user_id, role) values
  (9001, tests.pid('t_alice'), 'owner'),
  (9001, tests.pid('t_bob'),   'admin'),
  (9001, tests.pid('t_carol'), 'member'),
  (9002, tests.pid('t_alice'), 'owner'),
  (9002, tests.pid('t_bob'),   'admin'),
  (9002, tests.pid('t_carol'), 'member'),
  (9002, tests.pid('t_erin'),  'member'),
  (9003, tests.pid('t_alice'), 'owner'),
  (9003, tests.pid('t_carol'), 'member');

-- 公告：9101 一般(2026-01-01)、9102 置頂(2025-12-01)、9103 一般(2026-02-01)、9104 置頂(2025-12-01，id 較大)
insert into public.community_announcements (id, community_id, author_id, title, body, is_pinned, created_at, updated_at) values
  (9101, 9001, tests.pid('t_alice'), 'n1', 'b1', false, '2026-01-01 10:00:00', '2026-01-01 10:00:00'),
  (9102, 9001, tests.pid('t_alice'), 'n2', 'b2', true,  '2025-12-01 10:00:00', '2025-12-01 10:00:00'),
  (9103, 9001, tests.pid('t_bob'),   'n3', 'b3', false, '2026-02-01 10:00:00', '2026-02-01 10:00:00'),
  (9104, 9001, tests.pid('t_bob'),   'n4', 'b4', true,  '2025-12-01 10:00:00', '2025-12-01 10:00:00'),
  (9105, 9002, tests.pid('t_alice'), 'p1', 'pb', false, '2026-01-01 10:00:00', '2026-01-01 10:00:00');

-- 聊天：9301–9305（社群 9003）
insert into public.community_messages (id, community_id, sender_id, body, created_at) values
  (9301, 9003, tests.pid('t_alice'), 'm1', '2026-01-01 10:00:01'),
  (9302, 9003, tests.pid('t_carol'), 'm2', '2026-01-01 10:00:02'),
  (9303, 9003, tests.pid('t_alice'), 'm3', '2026-01-01 10:00:03'),
  (9304, 9003, tests.pid('t_carol'), 'm4', '2026-01-01 10:00:04'),
  (9305, 9003, tests.pid('t_alice'), 'm5', '2026-01-01 10:00:05');
insert into public.community_messages (id, community_id, sender_id, body) values
  (9306, 9002, tests.pid('t_alice'), 'private-chat');

-- 目標排序：9401(2026-01-01)、9402(2026-03-01)、9403(2026-01-01，id 較大)；9401 有兩個項目（position 反序插入）
insert into public.community_goals (id, community_id, title, created_by, created_at) values
  (9401, 9003, 'o1', tests.pid('t_alice'), '2026-01-01 09:00:00'),
  (9402, 9003, 'o2', tests.pid('t_alice'), '2026-03-01 09:00:00'),
  (9403, 9003, 'o3', tests.pid('t_alice'), '2026-01-01 09:00:00');
insert into public.goal_items (id, goal_id, title, position) values
  (9411, 9401, 'late', 1),
  (9412, 9401, 'early', 0);
-- 私密社群 9002 的目標與項目（跨社群存取測試）
insert into public.community_goals (id, community_id, title, created_by) values (9451, 9002, 'pg', tests.pid('t_alice'));
insert into public.goal_items (id, goal_id, title, position) values (9461, 9451, 'pi', 0);

-- ============================================================
-- 0. 函式屬性：14 支 RPC 都是 DEFINER＋search_path=''，anon 不可執行、authenticated 可執行
-- ============================================================
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'api_list_announcements','api_create_announcement','api_update_announcement','api_delete_announcement',
      'api_list_community_messages','api_send_community_message',
      'api_list_goals','api_create_goal','api_update_goal','api_delete_goal',
      'api_add_goal_item','api_delete_goal_item','api_complete_goal_item','api_uncomplete_goal_item')),
  14, '14 支 RPC 都存在');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'api_list_announcements','api_create_announcement','api_update_announcement','api_delete_announcement',
      'api_list_community_messages','api_send_community_message',
      'api_list_goals','api_create_goal','api_update_goal','api_delete_goal',
      'api_add_goal_item','api_delete_goal_item','api_complete_goal_item','api_uncomplete_goal_item')
      and p.prosecdef and p.proconfig @> array['search_path=""']
      and not has_function_privilege('anon', p.oid, 'execute')
      and has_function_privilege('authenticated', p.oid, 'execute')),
  14, '14 支 RPC：DEFINER、search_path 空、anon 無權限、authenticated 可執行');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname in ('announcement_json','community_message_json','goal_json')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  0, '新增的 app serializer：anon 與 authenticated 都不可執行');
select ok(
  pg_get_functiondef('public.api_add_goal_item(bigint,bigint,jsonb)'::regprocedure) ilike '%for update%',
  'api_add_goal_item 先 for update 鎖住目標再計算項目數與 position');
select is(
  (select count(*)::int from pg_proc p where p.oid in (
     'public.api_delete_announcement(bigint,bigint)'::regprocedure, 'public.api_delete_goal(bigint,bigint)'::regprocedure)
     and p.prorettype = 'void'::regtype),
  2, '兩支 delete 回傳 void');
select ok(
  pg_get_functiondef('public.api_send_community_message(bigint,jsonb)'::regprocedure) ilike '%rate_limit%',
  'api_send_community_message 有 rate limit');

-- 未登入（role=authenticated 但沒有 JWT）→ 14 支全部 401
select tests.login_as(tests.pid('t_alice'));
select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
select is(
  (select count(*)::int from unnest(array[
    $$select public.api_list_announcements(9001)$$,
    $$select public.api_create_announcement(9001, '{"title":"x","body":"y"}')$$,
    $$select public.api_update_announcement(9001, 9101, '{"title":"x"}')$$,
    $$select public.api_delete_announcement(9001, 9101)$$,
    $$select public.api_list_community_messages(9003, '{}')$$,
    $$select public.api_send_community_message(9003, '{"body":"x"}')$$,
    $$select public.api_list_goals(9003)$$,
    $$select public.api_create_goal(9001, '{"title":"x","items":[]}')$$,
    $$select public.api_update_goal(9003, 9401, '{"title":"x"}')$$,
    $$select public.api_delete_goal(9003, 9401)$$,
    $$select public.api_add_goal_item(9003, 9401, '{"title":"x"}')$$,
    $$select public.api_delete_goal_item(9003, 9411)$$,
    $$select public.api_complete_goal_item(9003, 9411)$$,
    $$select public.api_uncomplete_goal_item(9003, 9411)$$
  ]) q where tests.api_error(q) = '401:unauthorized'),
  14, '未登入：14 支 RPC 全部 401 unauthorized');

-- ============================================================
-- 1. 權限矩陣 V／M／A（V＝公開或成員、M＝成員、A＝owner／admin）
-- ============================================================
select tests.login_as(tests.pid('t_dave'));
-- V：公開社群非成員可讀公告；私密社群 403
select is(jsonb_array_length(public.api_list_announcements(9001)), 4, '公開社群：非成員可讀公告');
select is(tests.api_error($$select public.api_list_announcements(9002)$$), '403:not_member', '私密社群：非成員讀公告 → 403 not_member');
-- M：非成員不可讀聊天與目標（即使社群公開）
select is(tests.api_error($$select public.api_list_community_messages(9001, '{}')$$), '403:not_member', '公開社群：非成員不可讀聊天');
select is(tests.api_error($$select public.api_list_goals(9001)$$), '403:not_member', '公開社群：非成員不可讀目標');
select is(tests.api_error($$select public.api_send_community_message(9001, '{"body":"hi"}')$$), '403:not_member', '非成員不可發聊天');
select is(tests.api_error($$select public.api_complete_goal_item(9003, 9411)$$), '403:not_member', '非成員不可完成項目');
select is(tests.api_error($$select public.api_uncomplete_goal_item(9003, 9411)$$), '403:not_member', '非成員不可取消完成');
-- A：非成員不是管理員
select is(
  (select count(*)::int from unnest(array[
    $$select public.api_create_announcement(9001, '{"title":"x","body":"y"}')$$,
    $$select public.api_update_announcement(9001, 9101, '{"title":"x"}')$$,
    $$select public.api_delete_announcement(9001, 9101)$$,
    $$select public.api_create_goal(9001, '{"title":"x","items":[]}')$$,
    $$select public.api_update_goal(9003, 9401, '{"title":"x"}')$$,
    $$select public.api_delete_goal(9003, 9401)$$,
    $$select public.api_add_goal_item(9003, 9401, '{"title":"x"}')$$,
    $$select public.api_delete_goal_item(9003, 9411)$$
  ]) q where tests.api_error(q) = '403:not_admin'),
  8, '非成員：8 支管理寫入全部 403 not_admin');

select tests.login_as(tests.pid('t_carol'));
-- 一般成員：可讀、可聊天、可完成，但管理寫入 403 not_admin
select is(jsonb_array_length(public.api_list_announcements(9001)), 4, '成員可讀公告');
select is(jsonb_array_length(public.api_list_goals(9003)), 3, '成員可讀目標');
select is((public.api_list_community_messages(9003, '{}') ->> 'has_more')::boolean, false, '成員可讀聊天');
select is(
  (select count(*)::int from unnest(array[
    $$select public.api_create_announcement(9001, '{"title":"x","body":"y"}')$$,
    $$select public.api_update_announcement(9001, 9101, '{"title":"x"}')$$,
    $$select public.api_delete_announcement(9001, 9101)$$,
    $$select public.api_create_goal(9001, '{"title":"x","items":[]}')$$,
    $$select public.api_update_goal(9003, 9401, '{"title":"x"}')$$,
    $$select public.api_delete_goal(9003, 9401)$$,
    $$select public.api_add_goal_item(9003, 9401, '{"title":"x"}')$$,
    $$select public.api_delete_goal_item(9003, 9411)$$
  ]) q where tests.api_error(q) = '403:not_admin'),
  8, '一般成員：8 支管理寫入全部 403 not_admin');

-- 社群不存在 → 404 community_not_found（先於權限檢查）
select is(
  (select count(*)::int from unnest(array[
    $$select public.api_list_announcements(99999)$$,
    $$select public.api_create_announcement(99999, '{"title":"x","body":"y"}')$$,
    $$select public.api_update_announcement(99999, 1, '{"title":"x"}')$$,
    $$select public.api_delete_announcement(99999, 1)$$,
    $$select public.api_list_community_messages(99999, '{}')$$,
    $$select public.api_send_community_message(99999, '{"body":"x"}')$$,
    $$select public.api_list_goals(99999)$$,
    $$select public.api_create_goal(99999, '{"title":"x","items":[]}')$$,
    $$select public.api_update_goal(99999, 1, '{"title":"x"}')$$,
    $$select public.api_delete_goal(99999, 1)$$,
    $$select public.api_add_goal_item(99999, 1, '{"title":"x"}')$$,
    $$select public.api_delete_goal_item(99999, 1)$$,
    $$select public.api_complete_goal_item(99999, 1)$$,
    $$select public.api_uncomplete_goal_item(99999, 1)$$
  ]) q where tests.api_error(q) = '404:community_not_found'),
  14, '社群不存在：14 支 RPC 全部 404 community_not_found');

-- ============================================================
-- 2. 公告
-- ============================================================
select tests.login_as(tests.pid('t_alice'));
select is(
  (select array_agg((e ->> 'id')::bigint order by o) from jsonb_array_elements(public.api_list_announcements(9001)) with ordinality t(e, o)),
  array[9104, 9102, 9103, 9101]::bigint[], '公告排序：置頂優先，再 created_at 新→舊，再 id 大→小');
select is(
  tests.keys(public.api_list_announcements(9001) -> 0),
  tests.sorted(array['id','community_id','author','title','body','is_pinned','created_at','updated_at']),
  'Announcement 的 key 集合');
select is(
  tests.keys(public.api_list_announcements(9001) -> 0 -> 'author'),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade']),
  'Announcement.author 是 UserSummary');
select is(
  (select e -> 'author' ->> 'username' from jsonb_array_elements(public.api_list_announcements(9001)) e where (e ->> 'id')::bigint = 9103),
  't_bob', 'Announcement.author 取自 author_id');
select is(jsonb_array_length(public.api_list_announcements(9002)), 1, '公告只列出該社群的');

insert into r select 'a1', public.api_create_announcement(9001, '{"title":"  新公告  ","body":"  內容  ","is_pinned":true}');
select is(
  (select jsonb_build_object('title', v ->> 'title', 'body', v ->> 'body', 'is_pinned', v -> 'is_pinned',
                             'community_id', v -> 'community_id', 'author', v -> 'author' ->> 'username') from r where k = 'a1'),
  '{"title":"新公告","body":"內容","is_pinned":true,"community_id":9001,"author":"t_alice"}'::jsonb,
  '建立公告：去頭尾空白、作者是自己');
select is(
  tests.keys((select v from r where k = 'a1')),
  tests.sorted(array['id','community_id','author','title','body','is_pinned','created_at','updated_at']),
  '建立公告回傳 Announcement');
insert into r select 'a2', public.api_create_announcement(9001, '{"title":"t","body":"b"}');
select is((select v -> 'is_pinned' from r where k = 'a2'), 'false'::jsonb, 'is_pinned 預設 false');
select is(
  (select array_agg((e ->> 'id')::bigint order by o) from jsonb_array_elements(public.api_list_announcements(9001)) with ordinality t(e, o)),
  array[(select (v ->> 'id')::bigint from r where k = 'a1'), 9104, 9102, (select (v ->> 'id')::bigint from r where k = 'a2'), 9103, 9101]::bigint[],
  '新公告進入排序（置頂的新→舊在前；非置頂新建者最前）');

select is(tests.api_error($$select public.api_create_announcement(9001, '{"title":"   ","body":"b"}')$$), '422:validation_error', '標題只有空白 → 422');
select is(tests.api_error($$select public.api_create_announcement(9001, '{"title":"t","body":""}')$$), '422:validation_error', '內文為空 → 422');
select is(tests.api_error($$select public.api_create_announcement(9001, '{"body":"b"}')$$), '422:validation_error', '缺標題 → 422');
select is(tests.api_error(format($$select public.api_create_announcement(9001, '{"title":"%s","body":"b"}')$$, repeat('x', 101))), '422:validation_error', '標題 101 字 → 422');
select is(tests.api_error(format($$select public.api_create_announcement(9001, '{"title":"%s","body":"b"}')$$, repeat('x', 100))), 'ok', '標題 100 字可');
select is(tests.api_error(format($$select public.api_create_announcement(9001, '{"title":"t","body":"%s"}')$$, repeat('x', 5001))), '422:validation_error', '公告內文 5001 字 → 422');
select is(tests.api_error(format($$select public.api_update_announcement(9001, 9101, '{"body":"%s"}')$$, repeat('x', 5001))), '422:validation_error', '更新公告內文 5001 字 → 422');
select is(tests.api_error(format($$select public.api_update_announcement(9001, 9104, '{"body":"%s"}')$$, repeat('x', 5000))), 'ok', '更新公告內文 5000 字可');
select is(tests.api_error($$select public.api_create_announcement(9001, '{"title":"t","body":"b","is_pinned":"yes"}')$$), '422:validation_error', 'is_pinned 非布林 → 422');

-- 更新：只改有給的欄位
insert into r select 'u1', public.api_update_announcement(9001, 9101, '{"title":" 新標題 "}');
select is(
  (select jsonb_build_object('title', v ->> 'title', 'body', v ->> 'body', 'is_pinned', v -> 'is_pinned') from r where k = 'u1'),
  '{"title":"新標題","body":"b1","is_pinned":false}'::jsonb, '更新公告：只改 title');
insert into r select 'u2', public.api_update_announcement(9001, 9101, '{"is_pinned":true,"body":"nb"}');
select is(
  (select jsonb_build_object('title', v ->> 'title', 'body', v ->> 'body', 'is_pinned', v -> 'is_pinned') from r where k = 'u2'),
  '{"title":"新標題","body":"nb","is_pinned":true}'::jsonb, '更新公告：置頂與內文');
select is(tests.api_error($$select public.api_update_announcement(9001, 9101, '{"title":" "}')$$), '422:validation_error', '更新成空標題 → 422');
select is(tests.api_error($$select public.api_update_announcement(9001, 99999, '{"title":"x"}')$$), '404:announcement_not_found', '更新不存在的公告 → 404');
select is(tests.api_error($$select public.api_update_announcement(9001, 99999, '{"title":" "}')$$), '404:announcement_not_found', '404 先於欄位驗證');
select is(tests.api_error($$select public.api_update_announcement(9001, 9105, '{"title":"x"}')$$), '404:announcement_not_found', '公告屬於別的社群 → 404');

select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error($$select public.api_update_announcement(9001, 9103, '{"title":"by admin"}')$$), 'ok', 'admin 可更新（含他人公告）');

-- 刪除
select public.api_delete_announcement(9001, 9103);
select tests.logout();
select is((select count(*)::int from public.community_announcements where id = 9103), 0, '公告已刪除');
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error($$select public.api_delete_announcement(9001, 9103)$$), '404:announcement_not_found', '再刪一次 → 404');
select is(tests.api_error($$select public.api_delete_announcement(9001, 9105)$$), '404:announcement_not_found', '刪別的社群的公告 → 404');
select tests.logout();
select is((select count(*)::int from public.community_announcements where id = 9105), 1, '別的社群的公告沒被刪');

-- ============================================================
-- 3. 社群聊天與推播
-- ============================================================
select tests.login_as(tests.pid('t_carol'));
select is(
  public.api_list_community_messages(9003, '{}') -> 'items' -> 0 ->> 'id', '9301', '聊天 items 依 id 遞增');
select is(
  tests.keys(public.api_list_community_messages(9003, '{}')), tests.sorted(array['items','has_more']), 'CursorPage 的 key');
select is(
  tests.keys(public.api_list_community_messages(9003, '{}') -> 'items' -> 0),
  tests.sorted(array['id','community_id','sender','body','created_at']), 'CommunityMessage 的 key');
select is(
  tests.keys(public.api_list_community_messages(9003, '{}') -> 'items' -> 0 -> 'sender'),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade']), 'CommunityMessage.sender 是 UserSummary');
select is(
  (select array_agg((e ->> 'id')::bigint order by o) from jsonb_array_elements(public.api_list_community_messages(9003, '{"limit":2}') -> 'items') with ordinality t(e, o)),
  array[9304, 9305]::bigint[], 'limit=2：最新兩則（遞增）');
select is((public.api_list_community_messages(9003, '{"limit":2}') ->> 'has_more')::boolean, true, 'limit=2：has_more');
select is(
  (select array_agg((e ->> 'id')::bigint order by o) from jsonb_array_elements(public.api_list_community_messages(9003, '{"limit":2,"before_id":9304}') -> 'items') with ordinality t(e, o)),
  array[9302, 9303]::bigint[], 'before_id=9304：往前兩則');
select is((public.api_list_community_messages(9003, '{"limit":2,"before_id":9304}') ->> 'has_more')::boolean, true, 'before_id=9304：還有更早');
select is(
  (select array_agg((e ->> 'id')::bigint order by o) from jsonb_array_elements(public.api_list_community_messages(9003, '{"limit":2,"before_id":9302}') -> 'items') with ordinality t(e, o)),
  array[9301]::bigint[], 'before_id=9302：只剩 9301');
select is((public.api_list_community_messages(9003, '{"limit":2,"before_id":9302}') ->> 'has_more')::boolean, false, 'before_id=9302：沒有更多');
select is(jsonb_array_length(public.api_list_community_messages(9003, '{"limit":0}') -> 'items'), 1, 'limit 夾到最小 1');
select is(jsonb_array_length(public.api_list_community_messages(9003, '{"limit":1000}') -> 'items'), 5, 'limit 夾到最大 100（只有 5 則全部回傳）');
select is(jsonb_array_length(public.api_list_community_messages(9003, '{"before_id":null}') -> 'items'), 5, 'before_id=null 視為沒給');
select is(
  (select array_agg((e ->> 'id')::bigint) from jsonb_array_elements(public.api_list_community_messages(9002, '{}') -> 'items') e),
  array[9306]::bigint[], '聊天只列出該社群的訊息');

-- 發送與推播
insert into r select 'm1', public.api_send_community_message(9001, '{"body":"  hello  "}');
select is(
  (select jsonb_build_object('body', v ->> 'body', 'community_id', v -> 'community_id', 'sender', v -> 'sender' ->> 'username') from r where k = 'm1'),
  '{"body":"hello","community_id":9001,"sender":"t_carol"}'::jsonb, '發送訊息：去頭尾空白、sender 是自己');
select is(
  tests.keys((select v from r where k = 'm1')),
  tests.sorted(array['id','community_id','sender','body','created_at']), '發送回傳 CommunityMessage');
select tests.logout();
select is((select count(*)::int from public.community_messages where community_id = 9001), 1, '訊息已寫入');
select tests.login_as(tests.pid('t_carol'));

select is(tests.api_error($$select public.api_send_community_message(9001, '{"body":"   "}')$$), '422:validation_error', '空白訊息 → 422');
select is(tests.api_error($$select public.api_send_community_message(9001, '{}')$$), '422:validation_error', '缺 body → 422');
select is(tests.api_error(format($$select public.api_send_community_message(9001, '{"body":"%s"}')$$, repeat('x', 2001))), '422:validation_error', '2001 字 → 422');
select is(tests.api_error(format($$select public.api_send_community_message(9001, '{"body":"%s"}')$$, repeat('x', 2000))), 'ok', '2000 字可');

-- 推播：community.message 寫到每位成員的 topic，非成員沒有
select tests.logout();
select is(
  (select tests.sorted(array_agg(m.topic::text)) from realtime.messages m
    where m.event = 'community.message' and m.payload -> 'message' ->> 'id' = (select v ->> 'id' from r where k = 'm1')),
  tests.sorted(array['user:' || tests.pid('t_alice'), 'user:' || tests.pid('t_bob'), 'user:' || tests.pid('t_carol')]),
  '推播：社群 9001 的每位成員（含發送者）各一則，沒有非成員');
select is(
  (select m.payload -> 'message' from realtime.messages m
    where m.event = 'community.message' and m.topic = 'user:' || tests.pid('t_alice')
      and m.payload -> 'message' ->> 'id' = (select v ->> 'id' from r where k = 'm1')),
  (select v from r where k = 'm1'), '推播 payload.message 與回傳的 CommunityMessage 相同');
select is(
  (select count(*)::int from realtime.messages m
    where m.event = 'community.message'
      and m.topic in ('user:' || tests.pid('t_dave'), 'user:' || tests.pid('t_erin'))),
  0, '非成員（dave）與別的社群成員（erin）都沒有收到推播');

-- 失敗的發送不推播
select tests.login_as(tests.pid('t_dave'));
select tests.api_error($$select public.api_send_community_message(9001, '{"body":"nope"}')$$);
select tests.logout();
select is(
  (select count(*)::int from realtime.messages m where m.event = 'community.message' and m.payload -> 'message' ->> 'body' = 'nope'),
  0, '被拒絕的發送不產生推播');

-- rate limit：30/分；第 31 次 → 429
select tests.login_as(tests.pid('t_erin'));
select is(
  (select count(*)::int from generate_series(1, 30) g where public.api_send_community_message(9002, '{"body":"spam"}') is not null),
  30, '一分鐘內 30 則可以發送');
select is(tests.api_error($$select public.api_send_community_message(9002, '{"body":"spam"}')$$), '429:rate_limited', '第 31 則 → 429 rate_limited');

-- ============================================================
-- 4. 目標
-- ============================================================
select tests.login_as(tests.pid('t_alice'));
-- 排序與項目順序
select is(
  (select array_agg((e ->> 'id')::bigint order by o) from jsonb_array_elements(public.api_list_goals(9003)) with ordinality t(e, o)),
  array[9402, 9403, 9401]::bigint[], '目標排序：created_at 新→舊，再 id 大→小');
select is(
  (select array_agg((i ->> 'id')::bigint order by o) from jsonb_array_elements(public.api_list_goals(9003) -> 2 -> 'items') with ordinality t(i, o)),
  array[9412, 9411]::bigint[], '項目依 position 排序');
select is(
  tests.keys(public.api_list_goals(9003) -> 0),
  tests.sorted(array['id','community_id','title','description','due_date','created_by','created_at','items','member_count','progress','my_progress']),
  'Goal 的 key 集合');
select is(
  tests.keys(public.api_list_goals(9003) -> 2 -> 'items' -> 0),
  tests.sorted(array['id','title','position','completed_count','completed_by_me']), 'GoalItem 的 key 集合');
select is(
  tests.keys(public.api_list_goals(9003) -> 0 -> 'created_by'),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade']), 'Goal.created_by 是 UserSummary');
select is(
  (select jsonb_build_object('progress', e -> 'progress', 'my_progress', e -> 'my_progress', 'member_count', e -> 'member_count')
     from jsonb_array_elements(public.api_list_goals(9003)) e where (e ->> 'id')::bigint = 9402),
  '{"progress":0,"my_progress":0,"member_count":2}'::jsonb, '沒有項目的目標：progress、my_progress 都是 0');
select is(jsonb_array_length(public.api_list_goals(9002)), 1, '目標只列出該社群的');

-- 建立
insert into r select 'g1', public.api_create_goal(9001, '{"title":"  讀完第一章  ","description":"  d  ","due_date":"2026-12-31","items":["  a  ","b"]}');
select is(
  (select jsonb_build_object('title', v ->> 'title', 'description', v ->> 'description', 'due_date', v -> 'due_date',
                             'community_id', v -> 'community_id', 'by', v -> 'created_by' ->> 'username',
                             'member_count', v -> 'member_count', 'progress', v -> 'progress', 'my_progress', v -> 'my_progress')
     from r where k = 'g1'),
  '{"title":"讀完第一章","description":"d","due_date":"2026-12-31","community_id":9001,"by":"t_alice","member_count":3,"progress":0,"my_progress":0}'::jsonb,
  '建立目標：欄位正規化、member_count＝目前成員數');
select is(
  (select jsonb_agg(jsonb_build_object('title', i ->> 'title', 'position', i -> 'position', 'c', i -> 'completed_count', 'me', i -> 'completed_by_me') order by o)
     from r, jsonb_array_elements(v -> 'items') with ordinality t(i, o) where k = 'g1'),
  '[{"title":"a","position":0,"c":0,"me":false},{"title":"b","position":1,"c":0,"me":false}]'::jsonb,
  '建立目標：項目 position 從 0 起、去空白');
select is(
  tests.keys((select v from r where k = 'g1')),
  tests.sorted(array['id','community_id','title','description','due_date','created_by','created_at','items','member_count','progress','my_progress']),
  '建立目標回傳 Goal');
insert into r select 'g2', public.api_create_goal(9001, '{"title":"最簡","items":[]}');
select is(
  (select jsonb_build_object('description', v -> 'description', 'due_date', v -> 'due_date', 'items', v -> 'items') from r where k = 'g2'),
  '{"description":"","due_date":null,"items":[]}'::jsonb, '沒給 description、due_date：預設空字串與 null');
select is(public.api_create_goal(9001, '{"title":"沒給 items"}') -> 'items', '[]'::jsonb, '沒給 items 視為空陣列');

select is(tests.api_error($$select public.api_create_goal(9001, '{"title":"  ","items":[]}')$$), '422:validation_error', '標題空白 → 422');
select is(tests.api_error($$select public.api_create_goal(9001, '{"items":[]}')$$), '422:validation_error', '缺標題 → 422');
select is(tests.api_error(format($$select public.api_create_goal(9001, '{"title":"%s","items":[]}')$$, repeat('x', 101))), '422:validation_error', '標題 101 字 → 422');
select is(
  tests.api_error(format($$select public.api_create_goal(9001, '{"title":"t","items":%s}')$$, (select jsonb_agg('i' || g) from generate_series(1, 31) g))),
  '422:validation_error', '31 個項目 → 422');
select is(
  tests.api_error(format($$select public.api_create_goal(9001, '{"title":"t","items":%s}')$$, (select jsonb_agg('i' || g) from generate_series(1, 30) g))),
  'ok', '30 個項目可');
select is(tests.api_error($$select public.api_create_goal(9001, '{"title":"t","items":["a"," "]}')$$), '422:validation_error', '項目標題空白 → 422');
select is(tests.api_error(format($$select public.api_create_goal(9001, '{"title":"t","items":["%s"]}')$$, repeat('x', 101))), '422:validation_error', '項目標題 101 字 → 422');
select is(tests.api_error($$select public.api_create_goal(9001, '{"title":"t","items":"abc"}')$$), '422:validation_error', 'items 不是陣列 → 422');
select is(tests.api_error($$select public.api_create_goal(9001, '{"title":"t","items":[],"due_date":"not-a-date"}')$$), '422:validation_error', 'due_date 不是日期 → 422');
select is(tests.api_error($$select public.api_create_goal(9001, '{"title":"t","items":[],"due_date":"2026-02-30"}')$$), '422:validation_error', 'due_date 不存在的日期 → 422');
select is(tests.api_error($$select public.api_create_goal(9001, '{"title":"t","items":[],"due_date":null}')$$), 'ok', 'due_date=null 可');

-- 更新
insert into r select 'ug1', public.api_update_goal(9001, (select (v ->> 'id')::bigint from r where k = 'g1'), '{"title":" 新標題 "}');
select is(
  (select jsonb_build_object('title', v ->> 'title', 'description', v ->> 'description', 'due_date', v -> 'due_date') from r where k = 'ug1'),
  '{"title":"新標題","description":"d","due_date":"2026-12-31"}'::jsonb, '更新目標：只改 title，其餘保留');
insert into r select 'ug2', public.api_update_goal(9001, (select (v ->> 'id')::bigint from r where k = 'g1'), '{"description":"  ","due_date":null}');
select is(
  (select jsonb_build_object('title', v ->> 'title', 'description', v ->> 'description', 'due_date', v -> 'due_date') from r where k = 'ug2'),
  '{"title":"新標題","description":"","due_date":null}'::jsonb, '更新目標：description 可清空、due_date 明確給 null 會清掉');
insert into r select 'ug3', public.api_update_goal(9001, (select (v ->> 'id')::bigint from r where k = 'g1'), '{"due_date":"2027-01-02"}');
select is((select v ->> 'due_date' from r where k = 'ug3'), '2027-01-02', '更新目標：設定 due_date');
select is(
  tests.api_error(format($$select public.api_update_goal(9001, %s, '{"title":" "}')$$, (select (v ->> 'id') from r where k = 'g1'))),
  '422:validation_error', '更新成空標題 → 422');
select is(tests.api_error($$select public.api_update_goal(9001, 99999, '{"title":"x"}')$$), '404:goal_not_found', '更新不存在的目標 → 404');
select is(tests.api_error($$select public.api_update_goal(9001, 99999, '{"title":" "}')$$), '404:goal_not_found', '404 先於欄位驗證');
select is(tests.api_error(format($$select public.api_create_goal(9001, '{"title":"t","description":"%s","items":[]}')$$, repeat('x', 2001))), '422:validation_error', '目標描述 2001 字 → 422');
select is(tests.api_error(format($$select public.api_update_goal(9001, %s, '{"description":"%s"}')$$, (select (v ->> 'id') from r where k = 'g1'), repeat('x', 2001))), '422:validation_error', '更新目標描述 2001 字 → 422');
select is(tests.api_error(format($$select public.api_update_goal(9001, %s, '{"description":"%s"}')$$, (select (v ->> 'id') from r where k = 'g1'), repeat('x', 2000))), 'ok', '更新目標描述 2000 字可');
select is(tests.api_error($$select public.api_update_goal(9001, 9401, '{"title":"x"}')$$), '404:goal_not_found', '目標屬於別的社群 → 404');

-- 完成與進度（9001：alice、bob、carol 三位成員；g1 有 a、b 兩個項目）
insert into r select 'c1', public.api_complete_goal_item(9001, (select (v -> 'items' -> 0 ->> 'id')::bigint from r where k = 'g1'));
select is(
  (select jsonb_build_object('c', v -> 'items' -> 0 -> 'completed_count', 'me', v -> 'items' -> 0 -> 'completed_by_me',
                             'progress', v -> 'progress', 'my', v -> 'my_progress') from r where k = 'c1'),
  '{"c":1,"me":true,"progress":0.167,"my":0.5}'::jsonb, '完成第 1 項：progress 四捨五入到 3 位（1/6=0.167）、my_progress 0.5');
insert into r select 'c1b', public.api_complete_goal_item(9001, (select (v -> 'items' -> 0 ->> 'id')::bigint from r where k = 'g1'));
select is((select v -> 'items' -> 0 -> 'completed_count' from r where k = 'c1b'), '1'::jsonb, '重複完成：冪等，不報錯、不重複計數');
select tests.logout();
select is(
  (select count(*)::int from public.goal_item_completions where item_id = (select (v -> 'items' -> 0 ->> 'id')::bigint from r where k = 'g1')),
  1, '重複完成：資料列只有 1 筆');
select tests.login_as(tests.pid('t_alice'));

select tests.login_as(tests.pid('t_bob'));
select public.api_complete_goal_item(9001, (select (v -> 'items' -> 0 ->> 'id')::bigint from r where k = 'g1'));
select tests.login_as(tests.pid('t_carol'));
select public.api_complete_goal_item(9001, (select (v -> 'items' -> 0 ->> 'id')::bigint from r where k = 'g1'));
select tests.login_as(tests.pid('t_alice'));
insert into r select 'c2', public.api_complete_goal_item(9001, (select (v -> 'items' -> 1 ->> 'id')::bigint from r where k = 'g1'));
select is(
  (select jsonb_build_object('c0', v -> 'items' -> 0 -> 'completed_count', 'c1', v -> 'items' -> 1 -> 'completed_count',
                             'progress', v -> 'progress', 'my', v -> 'my_progress') from r where k = 'c2'),
  '{"c0":3,"c1":1,"progress":0.667,"my":1}'::jsonb, '3 位成員完成 4 次：4/6＝0.667；alice 完成全部 my_progress=1');

select tests.login_as(tests.pid('t_carol'));
select is(
  (select jsonb_build_object('me0', e -> 'items' -> 0 -> 'completed_by_me', 'me1', e -> 'items' -> 1 -> 'completed_by_me', 'my', e -> 'my_progress')
     from jsonb_array_elements(public.api_list_goals(9001)) e where (e ->> 'id')::bigint = (select (v ->> 'id')::bigint from r where k = 'g1')),
  '{"me0":true,"me1":false,"my":0.5}'::jsonb, 'completed_by_me 與 my_progress 依檢視者計算');

-- 取消完成（冪等）
insert into r select 'x1', public.api_uncomplete_goal_item(9001, (select (v -> 'items' -> 0 ->> 'id')::bigint from r where k = 'g1'));
select is(
  (select jsonb_build_object('c', v -> 'items' -> 0 -> 'completed_count', 'me', v -> 'items' -> 0 -> 'completed_by_me', 'my', v -> 'my_progress') from r where k = 'x1'),
  '{"c":2,"me":false,"my":0}'::jsonb, '取消完成：人數 -1、my_progress 歸零');
select is(
  tests.api_error(format($$select public.api_uncomplete_goal_item(9001, %s)$$, (select (v -> 'items' -> 0 ->> 'id') from r where k = 'g1'))),
  'ok', '重複取消完成：冪等，不報錯');
select public.api_complete_goal_item(9001, (select (v -> 'items' -> 0 ->> 'id')::bigint from r where k = 'g1'));

-- 項目必須屬於這個社群的目標
select is(tests.api_error($$select public.api_complete_goal_item(9001, 99999)$$), '404:item_not_found', '項目不存在 → 404 item_not_found');
select tests.login_as(tests.pid('t_alice'));
select is(tests.api_error($$select public.api_complete_goal_item(9001, 9461)$$), '404:item_not_found', '項目屬於別的社群的目標 → 404');
select is(tests.api_error($$select public.api_uncomplete_goal_item(9001, 9461)$$), '404:item_not_found', '取消完成：項目屬於別的社群 → 404');
select is(tests.api_error($$select public.api_delete_goal_item(9001, 9461)$$), '404:item_not_found', '刪除項目：項目屬於別的社群 → 404');
select tests.logout();
select is((select count(*)::int from public.goal_items where id = 9461), 1, '別的社群的項目沒被刪');
select tests.login_as(tests.pid('t_alice'));

-- 新增與刪除項目
insert into r select 'ai1', public.api_add_goal_item(9001, (select (v ->> 'id')::bigint from r where k = 'g1'), '{"title":"  c  "}');
select is(
  (select jsonb_agg(jsonb_build_object('title', i ->> 'title', 'position', i -> 'position') order by o)
     from r, jsonb_array_elements(v -> 'items') with ordinality t(i, o) where k = 'ai1'),
  '[{"title":"a","position":0},{"title":"b","position":1},{"title":"c","position":2}]'::jsonb, '新增項目：回傳整個目標，position＝最大值+1');
select is(tests.api_error(format($$select public.api_add_goal_item(9001, %s, '{"title":" "}')$$, (select (v ->> 'id') from r where k = 'g1'))), '422:validation_error', '新增空白項目 → 422');
select is(tests.api_error($$select public.api_add_goal_item(9001, 99999, '{"title":"x"}')$$), '404:goal_not_found', '新增項目：目標不存在 → 404');
select is(tests.api_error($$select public.api_add_goal_item(9001, 9401, '{"title":"x"}')$$), '404:goal_not_found', '新增項目：目標屬於別的社群 → 404');

insert into r select 'di1', public.api_delete_goal_item(9001, (select (v -> 'items' -> 1 ->> 'id')::bigint from r where k = 'g1'));
select is(
  (select jsonb_agg(jsonb_build_object('title', i ->> 'title', 'position', i -> 'position') order by o)
     from r, jsonb_array_elements(v -> 'items') with ordinality t(i, o) where k = 'di1'),
  '[{"title":"a","position":0},{"title":"c","position":2}]'::jsonb, '刪除項目：回傳整個目標，position 不重編');
select tests.logout();
select is(
  (select count(*)::int from public.goal_item_completions where item_id = (select (v -> 'items' -> 1 ->> 'id')::bigint from r where k = 'g1')),
  0, '刪除項目：連同完成紀錄一起刪除');
select tests.login_as(tests.pid('t_alice'));
insert into r select 'ai2', public.api_add_goal_item(9001, (select (v ->> 'id')::bigint from r where k = 'g1'), '{"title":"d"}');
select is((select v -> 'items' -> 2 -> 'position' from r where k = 'ai2'), '3'::jsonb, '刪除後再新增：position 仍是最大值+1');

-- 項目上限 30（建立時 0–30，新增也不得超過）
insert into r select 'g30', public.api_create_goal(9001, format('{"title":"full","items":%s}', (select jsonb_agg('i' || g) from generate_series(1, 30) g))::jsonb);
select is(
  tests.api_error(format($$select public.api_add_goal_item(9001, %s, '{"title":"31st"}')$$, (select (v ->> 'id') from r where k = 'g30'))),
  '422:validation_error', '已有 30 個項目再新增 → 422');

-- 刪除目標：連同項目與完成紀錄
select tests.logout();
select is(
  (select count(*)::int from public.goal_item_completions where item_id in (select id from public.goal_items where goal_id = (select (v ->> 'id')::bigint from r where k = 'g1'))) > 0,
  true, '刪除前：g1 的項目有完成紀錄');
select tests.login_as(tests.pid('t_alice'));
select public.api_delete_goal(9001, (select (v ->> 'id')::bigint from r where k = 'g1'));
select tests.logout();
select is(
  (select count(*)::int from public.goal_items where goal_id = (select (v ->> 'id')::bigint from r where k = 'g1')), 0, '刪除目標：項目一併刪除');
select is(
  (select count(*)::int from public.goal_item_completions c where not exists (select 1 from public.goal_items i where i.id = c.item_id)), 0, '刪除目標：沒有殘留的完成紀錄');
select tests.login_as(tests.pid('t_alice'));
select is(tests.api_error(format($$select public.api_delete_goal(9001, %s)$$, (select (v ->> 'id') from r where k = 'g1'))), '404:goal_not_found', '再刪一次 → 404');
select is(tests.api_error($$select public.api_delete_goal(9001, 9401)$$), '404:goal_not_found', '刪別的社群的目標 → 404');
select tests.logout();
select is((select count(*)::int from public.community_goals where id = 9401), 1, '別的社群的目標沒被刪');
select tests.login_as(tests.pid('t_alice'));

-- 進度只計算目前仍是成員的完成數
insert into r select 'p0', public.api_create_goal(9001, '{"title":"prog","items":["a","b"]}');
select public.api_complete_goal_item(9001, (select (v -> 'items' -> 0 ->> 'id')::bigint from r where k = 'p0'));
select public.api_complete_goal_item(9001, (select (v -> 'items' -> 1 ->> 'id')::bigint from r where k = 'p0'));
select tests.login_as(tests.pid('t_bob'));
select public.api_complete_goal_item(9001, (select (v -> 'items' -> 0 ->> 'id')::bigint from r where k = 'p0'));
select tests.login_as(tests.pid('t_carol'));
select public.api_complete_goal_item(9001, (select (v -> 'items' -> 0 ->> 'id')::bigint from r where k = 'p0'));
select tests.login_as(tests.pid('t_alice'));
select is(
  (select e ->> 'progress' from jsonb_array_elements(public.api_list_goals(9001)) e where (e ->> 'id')::bigint = (select (v ->> 'id')::bigint from r where k = 'p0')),
  '0.667', '3 位成員、2 項目、完成 4 次 → 0.667');
select tests.logout();
delete from public.community_members where community_id = 9001 and user_id = tests.pid('t_carol');
select tests.login_as(tests.pid('t_alice'));
select is(
  (select jsonb_build_object('progress', e -> 'progress', 'member_count', e -> 'member_count', 'c0', e -> 'items' -> 0 -> 'completed_count')
     from jsonb_array_elements(public.api_list_goals(9001)) e where (e ->> 'id')::bigint = (select (v ->> 'id')::bigint from r where k = 'p0')),
  '{"progress":0.75,"member_count":2,"c0":2}'::jsonb, 'carol 離開後：只算仍是成員者的完成數（3/(2×2)=0.75）');
select tests.logout();
select is(
  (select count(*)::int from public.goal_item_completions where user_id = tests.pid('t_carol')) > 0,
  true, '離開成員的完成紀錄仍保留（只是不計入）');

select * from finish();
rollback;
