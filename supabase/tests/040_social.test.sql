-- T5：invitations＋messages（12 支 RPC＋推播）
-- 不依賴 seed；fixture 的 username 一律以 t_ 開頭。對照 frontend/src/api/mock/handlers/{invitations,messages}.ts 與其 spec。
begin;
select plan(156);

delete from app.dev_flags;

select tests.create_user('t_alice', '{"nickname":"Alice Wang"}');
select tests.create_user('t_bob', '{"nickname":"Bobby"}');
select tests.create_user('t_carol');
select tests.create_user('t_dave');
select tests.create_user('t_erin');
select tests.create_user('t_frank', '{"is_active":false}');
select tests.create_user('t_gina');
select tests.create_user('t_hank');
select tests.create_user('t_zed');
select tests.create_user('t_yan');
select tests.create_user('t_nope');
select tests.create_user('t_spam');
select tests.create_user('t_inv');
select tests.create_user('t_blk');
select tests.create_user('t_blk2');

-- 測試用 helper（隨 rollback 消失）：SECURITY DEFINER，讓 authenticated 身分的測試也能檢視資料表。
create function tests.scalar(p text) returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin execute p into v; return v; end $$;
create function tests.inv_id(a text, b text) returns bigint language sql security definer set search_path = '' as $$
  select max(i.id) from public.invitations i where i.sender_id = tests.pid(a) and i.receiver_id = tests.pid(b) $$;
create function tests.msg_id(p_body text) returns bigint language sql security definer set search_path = '' as $$
  select max(m.id) from public.messages m where m.body = p_body $$;
create function tests.ids(p jsonb, p_path text[]) returns bigint[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg((e #>> p_path)::bigint order by o), '{}'::bigint[]) from jsonb_array_elements(p) with ordinality t(e, o) $$;
create function tests.bodies(p jsonb) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(e ->> 'body' order by o), '{}'::text[]) from jsonb_array_elements(p) with ordinality t(e, o) $$;
create function tests.inv_sql(p_receiver bigint, p_extra jsonb default '{}') returns text language sql immutable set search_path = '' as $$
  select format('select public.api_send_invitation(%L::jsonb)',
    (jsonb_build_object('receiver_id', p_receiver, 'purpose', 'skill', 'message', 'hi') || p_extra)::text) $$;
create function tests.api_detail(p text) returns text language plpgsql set search_path = '' as $$
declare v text;
begin execute p; return 'ok';
exception when others then get stacked diagnostics v = pg_exception_detail; return v; end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- ---- fixture（以 postgres 身分；每個語句分開）----
insert into public.posts (author_id, category, subcategory, title, body)
  values (tests.pid('t_bob'), 'recruit', 'x', 't5post', 'b');
insert into public.blocks (blocker_id, blocked_id) values
  (tests.pid('t_alice'), tests.pid('t_gina')),
  (tests.pid('t_hank'), tests.pid('t_alice'));
insert into public.connections (user_a_id, user_b_id, purpose, created_at) values
  (least(tests.pid('t_alice'), tests.pid('t_bob')), greatest(tests.pid('t_alice'), tests.pid('t_bob')), 'skill', '2026-01-01 10:00:00'),
  (least(tests.pid('t_alice'), tests.pid('t_carol')), greatest(tests.pid('t_alice'), tests.pid('t_carol')), 'course', '2026-02-01 10:00:00'),
  (least(tests.pid('t_alice'), tests.pid('t_spam')), greatest(tests.pid('t_alice'), tests.pid('t_spam')), 'other', '2026-02-02 10:00:00');
insert into public.invitations (sender_id, receiver_id, purpose, message, status, created_at, responded_at) values
  (tests.pid('t_dave'), tests.pid('t_alice'), 'course', 'dave msg', 'pending', '2026-03-01 09:00:00', null),
  (tests.pid('t_erin'), tests.pid('t_alice'), 'skill', 'erin msg', 'pending', '2026-03-02 09:00:00', null),
  (tests.pid('t_hank'), tests.pid('t_alice'), 'other', '', 'pending', '2026-03-03 09:00:00', null),
  (tests.pid('t_bob'), tests.pid('t_alice'), 'skill', 'old', 'accepted', '2026-01-01 08:00:00', '2026-01-01 09:00:00');
insert into public.messages (sender_id, receiver_id, body, created_at, read_at) values
  (tests.pid('t_bob'), tests.pid('t_alice'), 'b1', '2026-04-01 10:00:00', null),
  (tests.pid('t_alice'), tests.pid('t_bob'), 'a1', '2026-04-01 10:01:00', null),
  (tests.pid('t_bob'), tests.pid('t_alice'), 'b2', '2026-04-01 10:02:00', null),
  (tests.pid('t_carol'), tests.pid('t_alice'), 'c1', '2026-04-02 10:00:00', '2026-04-02 10:05:00'),
  (tests.pid('t_gina'), tests.pid('t_alice'), 'g1', '2026-03-30 10:00:00', null);

-- ============================================================
-- 0. 權限與函式屬性
-- ============================================================
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array[
      'api_send_invitation','api_list_invitations','api_accept_invitation','api_decline_invitation',
      'api_cancel_invitation','api_list_connections','api_remove_connection','api_list_conversations',
      'api_list_messages','api_send_message','api_mark_read','api_get_unread_count'])),
  12, '12 支 RPC 都存在');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'api_send_invitation','api_list_invitations','api_accept_invitation','api_decline_invitation',
      'api_cancel_invitation','api_list_connections','api_remove_connection','api_list_conversations',
      'api_list_messages','api_send_message','api_mark_read','api_get_unread_count')
      and p.prosecdef and p.proconfig @> array['search_path=""']
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')),
  12, '12 支 RPC：SECURITY DEFINER、search_path 為空、authenticated 可執行、anon 不可');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname in ('invitation_json', 'connection_json', 'message_json')
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  0, '新的 app serializer 不對 client 開放');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname in ('invitation_json', 'connection_json', 'message_json')),
  3, 'app.invitation_json／connection_json／message_json 存在');

select tests.login_anon();
select ok(tests.api_error('select public.api_get_unread_count()') like '42501:%', 'anon 不能 execute api_get_unread_count');
select tests.logout();
select is(tests.api_error('select public.api_get_unread_count()'), '401:unauthorized', '沒有 JWT → 401 unauthorized（require_me）');

-- ============================================================
-- 1. api_send_invitation
-- ============================================================
select tests.login_as(tests.pid('t_alice'));

select is(tests.api_error(tests.inv_sql(tests.pid('t_alice'))), '400:cannot_invite_self', '邀請自己 → 400 cannot_invite_self');
select is(tests.api_detail(tests.inv_sql(tests.pid('t_alice'))), '不能邀請自己', 'cannot_invite_self 的 detail');
select is(tests.api_error(tests.inv_sql(tests.pid('t_alice'), '{"purpose":"dating"}')), '422:validation_error', '不合法的 purpose → 422（驗證先於邀請自己）');
select is(tests.api_error(tests.inv_sql(tests.pid('t_zed'), jsonb_build_object('message', repeat('x', 501)))), '422:validation_error', 'message 超過 500 字 → 422');
select is(tests.api_error(tests.inv_sql(tests.pid('t_zed'), '{"message":5}')), '422:validation_error', 'message 不是字串 → 422');
select is(tests.api_error(tests.inv_sql(tests.pid('t_zed'), '{"receiver_id":null}')), '422:validation_error', 'receiver_id 為 null → 422');
select is(tests.api_error(tests.inv_sql(tests.pid('t_zed'), '{"receiver_id":"abc"}')), '422:validation_error', 'receiver_id 不是數字 → 422');
select is(tests.api_error(tests.inv_sql(tests.pid('t_zed'), '{"post_id":"abc"}')), '422:validation_error', 'post_id 不是數字 → 422');
select is(tests.api_error(tests.inv_sql(999999)), '404:user_not_found', '對象不存在 → 404 user_not_found');
select is(tests.api_detail(tests.inv_sql(999999)), '找不到使用者', 'user_not_found 的 detail');
select is(tests.api_error(tests.inv_sql(tests.pid('t_frank'))), '404:user_not_found', '對象已停用 → 404 user_not_found');
select is(tests.api_error(tests.inv_sql(tests.pid('t_gina'))), '403:blocked', '我封鎖的對象 → 403 blocked');
select is(tests.api_detail(tests.inv_sql(tests.pid('t_gina'))), '無法與此使用者互動', 'blocked 的 detail');
select is(tests.api_error(tests.inv_sql(tests.pid('t_hank'))), '403:blocked', '封鎖我的對象 → 403 blocked（雙向）');
select is(tests.api_error(tests.inv_sql(tests.pid('t_bob'))), '409:already_connected', '已連結 → 409 already_connected');
select is(tests.api_error(tests.inv_sql(tests.pid('t_dave'))), '409:reverse_invitation_pending', '對方已邀請我 → 409 reverse_invitation_pending');
select is(tests.api_detail(tests.inv_sql(tests.pid('t_dave'))), '對方已經邀請你，請直接接受', 'reverse_invitation_pending 的 detail');
select is(tests.api_error(tests.inv_sql(tests.pid('t_zed'), '{"post_id":999999}')), '404:post_not_found', '貼文不存在 → 404 post_not_found');
select is(tests.api_detail(tests.inv_sql(tests.pid('t_zed'), '{"post_id":999999}')), '找不到貼文', 'post_not_found 的 detail');

select is(
  tests.keys(public.api_send_invitation(jsonb_build_object(
    'receiver_id', tests.pid('t_zed'), 'purpose', 'project', 'message', '  一起做專案  ',
    'post_id', tests.scalar($$select id from public.posts where title = 't5post'$$)::bigint))),
  array['created_at','id','message','post_id','purpose','receiver','responded_at','sender','status'],
  'Invitation key 集合 = types.ts（9 個）');
select is(tests.scalar($$select message || '|' || status || '|' || purpose || '|' || (post_id is not null)::text || '|' || (responded_at is null)::text from public.invitations where status = 'pending' and receiver_id = $$ || tests.pid('t_zed')),
  '  一起做專案  |pending|project|true|true', '送出後：message 原樣保存（與 mock 相同，不去除空白）、pending、帶 post_id、responded_at 為 null');
select is(tests.api_error(tests.inv_sql(tests.pid('t_zed'))), '409:invitation_pending', '已送出且 pending → 409 invitation_pending');
select is(tests.api_detail(tests.inv_sql(tests.pid('t_zed'))), '已送出邀請，等待對方回覆', 'invitation_pending 的 detail');
select is(tests.api_error(tests.inv_sql(tests.pid('t_yan'), '{"message":""}')), 'ok', '空 message 可送出（只限制 500 字）');
select is(tests.api_error(tests.inv_sql(tests.pid('t_nope'), jsonb_build_object('message', repeat('x', 500)))), 'ok', 'message 剛好 500 字可送出');

-- ============================================================
-- 2. api_list_invitations
-- ============================================================
select is(tests.ids(public.api_list_invitations(), '{sender,id}'),
  array[tests.pid('t_hank'), tests.pid('t_erin'), tests.pid('t_dave')],
  '預設 received＋pending：新→舊');
select is(tests.keys(public.api_list_invitations() -> 0),
  array['created_at','id','message','post_id','purpose','receiver','responded_at','sender','status'],
  'list_invitations 項目 key 集合');
select is(tests.keys(public.api_list_invitations() -> 0 -> 'sender'),
  array['avatar_url','department','grade','id','nickname','school','username'], 'Invitation.sender 為 UserSummary');
select is(tests.ids(public.api_list_invitations('{"box":"received","status":"all"}'), '{sender,id}'),
  array[tests.pid('t_hank'), tests.pid('t_erin'), tests.pid('t_dave'), tests.pid('t_bob')],
  'status=all 包含已處理的邀請');
select is(tests.ids(public.api_list_invitations('{"box":"sent"}'), '{receiver,id}'),
  array[tests.pid('t_nope'), tests.pid('t_yan'), tests.pid('t_zed')],
  'box=sent：新→舊（同時間依 id 遞減）');
select is(tests.api_error($$select public.api_list_invitations('{"box":"x"}')$$), '422:validation_error', '未知 box → 422');
select is(tests.api_error($$select public.api_list_invitations('{"status":"x"}')$$), '422:validation_error', '未知 status → 422');

-- ============================================================
-- 3. accept／decline／cancel
-- ============================================================
select is(tests.api_error(format('select public.api_accept_invitation(%s)', tests.inv_id('t_alice', 't_zed'))), '404:not_found', '非 receiver 接受 → 404 not_found');
select is(tests.api_detail(format('select public.api_accept_invitation(%s)', tests.inv_id('t_alice', 't_zed'))), '找不到邀請', 'not_found 的 detail');
select is(tests.api_error('select public.api_accept_invitation(999999)'), '404:not_found', '邀請不存在 → 404');
select is(tests.api_error(format('select public.api_accept_invitation(%s)', tests.inv_id('t_bob', 't_alice'))), '409:invitation_not_pending', '已處理 → 409 invitation_not_pending');
select is(tests.api_detail(format('select public.api_accept_invitation(%s)', tests.inv_id('t_bob', 't_alice'))), '這則邀請已經處理過了', 'invitation_not_pending 的 detail');
select is(tests.api_error(format('select public.api_accept_invitation(%s)', tests.inv_id('t_hank', 't_alice'))), '403:blocked', '對方封鎖我 → accept 403 blocked');

select is(
  (select jsonb_build_object('outer', tests.keys(o), 'inv', tests.keys(o -> 'invitation'), 'conn', tests.keys(o -> 'connection'),
      'user', tests.keys(o -> 'connection' -> 'user'), 'status', o -> 'invitation' ->> 'status',
      'peer', (o -> 'connection' -> 'user' ->> 'id')::bigint, 'purpose', o -> 'connection' ->> 'purpose',
      'responded', o -> 'invitation' ->> 'responded_at' is not null)
     from (select public.api_accept_invitation(tests.inv_id('t_dave', 't_alice')) o) s),
  jsonb_build_object('outer', array['connection','invitation'], 'inv', array['created_at','id','message','post_id','purpose','receiver','responded_at','sender','status'],
    'conn', array['created_at','id','purpose','user'], 'user', array['avatar_url','department','grade','id','nickname','school','username'],
    'status', 'accepted', 'peer', tests.pid('t_dave'), 'purpose', 'course', 'responded', true),
  'accept：AcceptOut 形狀；connection.user 是對方；purpose 沿用邀請');
select is(tests.scalar(format('select invitation_id from public.connections where user_a_id = %s and user_b_id = %s', tests.pid('t_alice'), tests.pid('t_dave'))),
  tests.inv_id('t_dave', 't_alice')::text, 'accept：connection 記錄 invitation_id');
select is(tests.scalar(format('select count(*) from public.connections where user_a_id = %s and user_b_id = %s and user_a_id < user_b_id',
    tests.pid('t_alice'), tests.pid('t_dave'))), '1', 'accept：connections 以 (小, 大) 儲存');
select is(tests.api_error(format('select public.api_accept_invitation(%s)', tests.inv_id('t_dave', 't_alice'))), '409:invitation_not_pending', '重複 accept → 409');

select tests.login_as(tests.pid('t_zed'));
select is(tests.api_error(format('select public.api_accept_invitation(%s)', tests.inv_id('t_alice', 't_zed'))), 'ok', 'sender 的 id 較小時，accept 也成功');
select is(tests.scalar(format('select count(*) from public.connections where user_a_id = %s and user_b_id = %s',
    tests.pid('t_alice'), tests.pid('t_zed'))), '1', 'accept：sender 較小時 connections 仍是 (小, 大)');
select is(tests.ids(public.api_list_connections(), '{user,id}'), array[tests.pid('t_alice')], '對方（zed）也看得到這筆連結');

select tests.login_as(tests.pid('t_alice'));
select is(tests.api_error(format('select public.api_decline_invitation(%s)', tests.inv_id('t_erin', 't_alice'))), 'ok', 'receiver 可以拒絕');
select is(tests.scalar(format('select status || (responded_at is not null)::text from public.invitations where id = %s', tests.inv_id('t_erin', 't_alice'))),
  'declinedtrue', 'decline：status=declined、responded_at 有值');
select is(tests.api_error(format('select public.api_decline_invitation(%s)', tests.inv_id('t_erin', 't_alice'))), '409:invitation_not_pending', '重複 decline → 409');
select is(tests.api_error(format('select public.api_decline_invitation(%s)', tests.inv_id('t_alice', 't_yan'))), '404:not_found', 'sender 不能 decline → 404');
select is(tests.api_error('select public.api_decline_invitation(999999)'), '404:not_found', 'decline 不存在 → 404');
select is(
  (select jsonb_build_object('keys', tests.keys(o), 'status', o ->> 'status') from (select public.api_decline_invitation(tests.inv_id('t_hank', 't_alice')) o) s),
  jsonb_build_object('keys', array['created_at','id','message','post_id','purpose','receiver','responded_at','sender','status'], 'status', 'declined'),
  'decline 回傳 Invitation（即使對方封鎖我也可以拒絕，與 mock 相同）');

select tests.login_as(tests.pid('t_yan'));
select is(tests.api_error(format('select public.api_cancel_invitation(%s)', tests.inv_id('t_alice', 't_yan'))), '404:not_found', 'receiver 不能 cancel → 404');
select tests.login_as(tests.pid('t_alice'));
select is(
  (select o ->> 'status' || (o ->> 'responded_at' is not null)::text from (select public.api_cancel_invitation(tests.inv_id('t_alice', 't_yan')) o) s),
  'cancelledtrue', 'sender 可以 cancel：status=cancelled、responded_at 有值');
select is(tests.api_error(format('select public.api_cancel_invitation(%s)', tests.inv_id('t_alice', 't_yan'))), '409:invitation_not_pending', '重複 cancel → 409');
select is(tests.api_error('select public.api_cancel_invitation(999999)'), '404:not_found', 'cancel 不存在 → 404');
select is(tests.api_error(tests.inv_sql(tests.pid('t_yan'))), 'ok', 'cancel 後可以重新邀請');
select is(tests.ids(public.api_list_invitations('{"box":"sent"}'), '{receiver,id}'),
  array[tests.pid('t_yan'), tests.pid('t_nope')], 'sent＋pending 不含已取消／已接受的邀請');

-- ============================================================
-- 4. connections
-- ============================================================
select is(tests.ids(public.api_list_connections(), '{user,id}'),
  array[tests.pid('t_zed'), tests.pid('t_dave'), tests.pid('t_spam'), tests.pid('t_carol'), tests.pid('t_bob')],
  'list_connections：新→舊（同時間依 id 遞減）');
select is(tests.keys(public.api_list_connections() -> 0), array['created_at','id','purpose','user'], 'Connection key 集合');
select is(tests.keys(public.api_list_connections() -> 0 -> 'user'),
  array['avatar_url','department','grade','id','nickname','school','username'], 'Connection.user 為 UserSummary');
select is(tests.ids(public.api_list_connections('bobby'), '{user,id}'), array[tests.pid('t_bob')], 'q 比對暱稱（不分大小寫）');
select is(tests.ids(public.api_list_connections('T_CAR'), '{user,id}'), array[tests.pid('t_carol')], 'q 比對 username（不分大小寫）');
select is(tests.ids(public.api_list_connections('%'), '{user,id}'), '{}'::bigint[], 'q 的 % 不是萬用字元');
select is(tests.ids(public.api_list_connections('不存在的人'), '{user,id}'), '{}'::bigint[], 'q 無符合 → 空陣列');
select is(array_length(tests.ids(public.api_list_connections('  '), '{user,id}'), 1), 5, 'q 只有空白 → 視為沒有篩選');

select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error(format('select public.api_remove_connection(%s)',
    tests.scalar(format('select id from public.connections where user_b_id = %s', tests.pid('t_carol'))))), '404:not_found', '非當事人解除連結 → 404');
select is(tests.api_detail('select public.api_remove_connection(999999)'), '找不到連結', 'remove 不存在 → detail');

-- ============================================================
-- 5. messages：對話列表、未讀、分頁
-- ============================================================
select tests.login_as(tests.pid('t_alice'));
select is(tests.ids(public.api_list_conversations(), '{peer,id}'),
  array[tests.pid('t_carol'), tests.pid('t_bob'), tests.pid('t_gina')], 'list_conversations：依最後一則訊息新→舊');
select is(tests.keys(public.api_list_conversations() -> 0), array['can_send','last_message','peer','unread_count'], 'Conversation key 集合');
select is(tests.keys(public.api_list_conversations() -> 0 -> 'last_message'),
  array['body','created_at','id','read_at','receiver_id','sender_id'], 'Message key 集合（6 個）');
select is(tests.keys(public.api_list_conversations() -> 0 -> 'peer'),
  array['avatar_url','department','grade','id','nickname','school','username'], 'Conversation.peer 為 UserSummary');
select is(tests.bodies((select jsonb_agg(e -> 'last_message') from jsonb_array_elements(public.api_list_conversations()) e)),
  array['c1','b2','g1'], 'last_message 是該對話最新的一則');
select is((select array_agg((e ->> 'unread_count')::int order by o) from jsonb_array_elements(public.api_list_conversations()) with ordinality t(e, o)),
  array[0, 2, 1], 'unread_count：對方傳給我且未讀的數量');
select is((select array_agg((e ->> 'can_send')::boolean order by o) from jsonb_array_elements(public.api_list_conversations()) with ordinality t(e, o)),
  array[true, true, false], 'can_send：已連結且未封鎖');
select is(public.api_get_unread_count(), '{"total":3}'::jsonb, 'get_unread_count：各對話未讀加總');
select is(tests.keys(public.api_get_unread_count()), array['total'], 'UnreadOut key 集合');

select tests.login_as(tests.pid('t_nope'));
select is(public.api_list_conversations(), '[]'::jsonb, '沒有往來 → 空陣列');
select is(public.api_get_unread_count(), '{"total":0}'::jsonb, '沒有未讀 → total 0');

select tests.login_as(tests.pid('t_alice'));
select is(public.api_list_messages(tests.pid('t_bob')) -> 'has_more', 'false'::jsonb, 'list_messages：has_more');
select is(tests.keys(public.api_list_messages(tests.pid('t_bob'))), array['has_more','items'], 'CursorPage key 集合');
select is(tests.bodies(public.api_list_messages(tests.pid('t_bob')) -> 'items'), array['b1','a1','b2'], '訊息依 id 遞增');
select is(tests.keys(public.api_list_messages(tests.pid('t_bob')) -> 'items' -> 0),
  array['body','created_at','id','read_at','receiver_id','sender_id'], 'items 為 Message');
select is(
  (select jsonb_build_object('bodies', tests.bodies(o -> 'items'), 'more', o -> 'has_more')
     from (select public.api_list_messages(tests.pid('t_bob'), '{"limit":2}') o) s),
  '{"bodies":["a1","b2"],"more":true}'::jsonb, 'limit=2 取最新 2 則，has_more=true');
select is(
  (select jsonb_build_object('bodies', tests.bodies(o -> 'items'), 'more', o -> 'has_more')
     from (select public.api_list_messages(tests.pid('t_bob'), jsonb_build_object('before_id', tests.msg_id('a1'), 'limit', 30)) o) s),
  '{"bodies":["b1"],"more":false}'::jsonb, 'before_id：只取更早的訊息');
select is(
  (select jsonb_build_object('bodies', tests.bodies(o -> 'items'), 'more', o -> 'has_more')
     from (select public.api_list_messages(tests.pid('t_bob'), jsonb_build_object('before_id', tests.msg_id('b2'), 'limit', 1)) o) s),
  '{"bodies":["a1"],"more":true}'::jsonb, 'before_id＋limit：往回翻一頁');
select is(tests.api_error(format('select public.api_list_messages(%s, ''{"before_id":"abc"}'')', tests.pid('t_bob'))), '422:validation_error', 'before_id 非數字 → 422');
select is(tests.api_error(format('select public.api_list_messages(%s, ''{"before_id":"99999999999999999999"}'')', tests.pid('t_bob'))), '422:validation_error', 'before_id 超出 bigint 範圍 → 422（非 500）');
select is(tests.bodies(public.api_list_messages(tests.pid('t_bob'), '{"limit":0}') -> 'items'), array['b2'], 'limit 夾到最小 1');
select is(tests.api_error(format('select public.api_list_messages(%s, ''{"limit":"abc"}'')', tests.pid('t_bob'))), '422:validation_error', 'limit 非數字 → 422');
select is(tests.api_error(format('select public.api_list_messages(%s, ''{"limit":"1e999"}'')', tests.pid('t_bob'))), '422:validation_error', 'limit 科學記號 → 422');
select is(tests.api_error(format('select public.api_list_messages(%s, ''{"limit":"99999999999999999999999999"}'')', tests.pid('t_bob'))), '422:validation_error', 'limit 超長數字 → 422');
select is(tests.bodies(public.api_list_messages(tests.pid('t_bob'), '{"limit":"1"}') -> 'items'), array['b2'], 'limit 字串數字可用');
select is(tests.bodies(public.api_list_messages(tests.pid('t_gina')) -> 'items'), array['g1'], '封鎖對象的歷史訊息仍可讀（與 mock 相同）');
select is(public.api_list_messages(tests.pid('t_zed')), '{"items":[],"has_more":false}'::jsonb, '沒有訊息 → 空頁');
select is(tests.api_error('select public.api_list_messages(999999)'), '404:user_not_found', 'list_messages 對象不存在 → 404');
select is(tests.api_error(format('select public.api_list_messages(%s)', tests.pid('t_frank'))), '404:user_not_found', 'list_messages 對象已停用 → 404');

-- ============================================================
-- 6. send_message、推播
-- ============================================================
select is(tests.api_error(format($q$select public.api_send_message(999999, '{"body":"   "}')$q$)), '422:validation_error', '空白訊息 → 422（驗證先於對象檢查）');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"%s"}')$q$, tests.pid('t_bob'), repeat('a', 2001))), '422:validation_error', '超過 2000 字 → 422');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"%s"}')$q$, tests.pid('t_bob'), repeat('😀', 2001))), '422:validation_error', '以 code point 計算：2001 個 emoji → 422');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":1}')$q$, tests.pid('t_bob'))), '422:validation_error', 'body 不是字串 → 422');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{}')$q$, tests.pid('t_bob'))), '422:validation_error', '缺 body → 422');
select is(tests.api_error($q$select public.api_send_message(999999, '{"body":"hi"}')$q$), '404:user_not_found', '對象不存在 → 404');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"hi"}')$q$, tests.pid('t_frank'))), '404:user_not_found', '對象已停用 → 404');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"hi"}')$q$, tests.pid('t_gina'))), '403:blocked', '封鎖對象 → 403 blocked');
select is(tests.api_detail(format($q$select public.api_send_message(%s, '{"body":"hi"}')$q$, tests.pid('t_gina'))), '目前無法私訊這位使用者', 'blocked 的 detail');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"hi"}')$q$, tests.pid('t_hank'))), '403:blocked', '對方封鎖我 → 403 blocked（雙向）');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"hi"}')$q$, tests.pid('t_nope'))), '403:not_connected', '未連結 → 403 not_connected');
select is(tests.api_detail(format($q$select public.api_send_message(%s, '{"body":"hi"}')$q$, tests.pid('t_nope'))), '建立連結後才能私訊', 'not_connected 的 detail');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"hi"}')$q$, tests.pid('t_alice'))), '403:not_connected', '傳給自己 → 403 not_connected');
select is(tests.scalar($q$select count(*) from realtime.messages where topic in (select 'user:' || p.id from public.profiles p where p.username like 't\_%')$q$), '0', '失敗的呼叫不推播');

select is(
  (select jsonb_build_object('keys', tests.keys(o), 'body', o ->> 'body', 'sender', (o ->> 'sender_id')::bigint,
      'receiver', (o ->> 'receiver_id')::bigint, 'read_at', o -> 'read_at')
     from (select public.api_send_message(tests.pid('t_bob'), '{"body":"  hello 你好  "}') o) s),
  jsonb_build_object('keys', array['body','created_at','id','read_at','receiver_id','sender_id'], 'body', 'hello 你好',
    'sender', tests.pid('t_alice'), 'receiver', tests.pid('t_bob'), 'read_at', null),
  'send_message：回傳 Message，body 去除前後空白，read_at 為 null');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"%s"}')$q$, tests.pid('t_bob'), repeat('a', 2000))), 'ok', '剛好 2000 字可送出');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"%s"}')$q$, tests.pid('t_bob'), repeat('😀', 2000))), 'ok', '2000 個 emoji 可送出（以 code point 計）');

select is(tests.scalar(format($q$select count(*) from realtime.messages where topic = 'user:%s' and event = 'dm.new'$q$, tests.pid('t_alice'))),
  '3', 'dm.new 推給寄件者（3 則成功的訊息）');
select is(tests.scalar(format($q$select count(*) from realtime.messages where topic = 'user:%s' and event = 'dm.new'$q$, tests.pid('t_bob'))),
  '3', 'dm.new 推給收件者');
select is(
  tests.scalar(format($q$select (payload - 'id')::text from realtime.messages where topic = 'user:%s' and event = 'dm.new' order by (payload -> 'message' ->> 'id')::bigint limit 1$q$, tests.pid('t_bob')))::jsonb,
  tests.scalar($q$select jsonb_build_object('message', jsonb_build_object('id', m.id, 'sender_id', m.sender_id, 'receiver_id', m.receiver_id,
      'body', m.body, 'created_at', m.created_at, 'read_at', m.read_at))::text from public.messages m where m.body = 'hello 你好'$q$)::jsonb,
  'dm.new payload ＝ {message: Message}');
select is(
  tests.scalar(format($q$select (payload - 'id')::text from realtime.messages where topic = 'user:%s' and event = 'dm.new' order by (payload -> 'message' ->> 'id')::bigint limit 1$q$, tests.pid('t_alice')))::jsonb,
  tests.scalar(format($q$select (payload - 'id')::text from realtime.messages where topic = 'user:%s' and event = 'dm.new' order by (payload -> 'message' ->> 'id')::bigint limit 1$q$, tests.pid('t_bob')))::jsonb,
  '寄件者與收件者收到相同的 dm.new payload');
select is(
  tests.scalar(format($q$select (select jsonb_agg(t order by t) from (select (payload ->> 'total')::int t from realtime.messages where topic = 'user:%s' and event = 'unread.update') x)::text$q$, tests.pid('t_bob')))::jsonb,
  '[2,3,4]'::jsonb, 'unread.update 推給收件者，total 依序是他的全部未讀（a1 與每則新訊息；真實 realtime.messages 的 id 是 uuid，不能用來排序）');
select is(tests.scalar(format($q$select count(*) from realtime.messages where topic = 'user:%s' and event = 'unread.update'$q$, tests.pid('t_alice'))),
  '0', '寄件者不會收到 unread.update');
select is(tests.scalar($q$select count(distinct topic) from realtime.messages where topic in (select 'user:' || p.id from public.profiles p where p.username like 't\_%')$q$), '2', '只推給雙方的 user:<id> 頻道');
select is(tests.scalar($q$select count(*) from realtime.messages where topic in (select 'user:' || p.id from public.profiles p where p.username like 't\_%') and (private is not true or extension <> 'broadcast')$q$), '0', '推播都是 private broadcast');

-- ============================================================
-- 7. mark_read
-- ============================================================
select is(tests.api_error('select public.api_mark_read(999999)'), '404:user_not_found', 'mark_read 對象不存在 → 404');
select is(tests.api_error(format('select public.api_mark_read(%s)', tests.pid('t_frank'))), '404:user_not_found', 'mark_read 對象已停用 → 404');
select is(public.api_mark_read(tests.pid('t_bob')), '{"total":1}'::jsonb, 'mark_read：回傳剩餘未讀（只剩 gina 的一則）');
select is(tests.scalar(format('select count(*) from public.messages where sender_id = %s and receiver_id = %s and read_at is null', tests.pid('t_bob'), tests.pid('t_alice'))),
  '0', 'mark_read：對方傳給我的訊息都已讀');
select is(tests.scalar(format('select count(*) from public.messages where sender_id = %s and receiver_id = %s and read_at is not null', tests.pid('t_alice'), tests.pid('t_bob'))),
  '0', 'mark_read：我傳給對方的訊息不會被標記');
select is(tests.scalar(format($q$select count(*) from realtime.messages where topic = 'user:%s' and event = 'unread.update'$q$, tests.pid('t_alice'))), '1', 'mark_read 推 unread.update 給自己');
select is(
  tests.scalar(format($q$select (payload - 'id')::text from realtime.messages where topic = 'user:%s' and event = 'unread.update'$q$, tests.pid('t_alice')))::jsonb,
  '{"total":1}'::jsonb, 'mark_read 的 unread.update payload');
select is(public.api_mark_read(tests.pid('t_carol')), '{"total":1}'::jsonb, 'mark_read：已讀的訊息再標記不改變 total');
select is(tests.scalar(format('select read_at::text from public.messages where id = %s', tests.msg_id('c1'))), '2026-04-02 10:05:00', 'mark_read 不覆寫已存在的 read_at');
select is(public.api_mark_read(tests.pid('t_zed')), '{"total":1}'::jsonb, 'mark_read：沒有訊息的對象也回傳目前 total');
select is(public.api_get_unread_count(), '{"total":1}'::jsonb, 'get_unread_count 與 mark_read 一致');

-- ============================================================
-- 8. 解除連結後
-- ============================================================
select is(tests.api_error(format('select public.api_remove_connection(%s)',
    tests.scalar(format('select id from public.connections where user_b_id = %s', tests.pid('t_carol'))))), 'ok', '當事人可以解除連結');
select is(tests.ids(public.api_list_connections(), '{user,id}'),
  array[tests.pid('t_zed'), tests.pid('t_dave'), tests.pid('t_spam'), tests.pid('t_bob')], '解除後從列表消失');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"hi"}')$q$, tests.pid('t_carol'))), '403:not_connected', '解除連結後不能私訊');
select is((select (e ->> 'can_send')::boolean from jsonb_array_elements(public.api_list_conversations()) e where (e -> 'peer' ->> 'id')::bigint = tests.pid('t_carol')),
  false, '解除連結後 can_send 為 false，對話仍保留');
select is(tests.api_error(tests.inv_sql(tests.pid('t_carol'))), 'ok', '解除連結後可以重新邀請');

-- 已連結的對象被封鎖後：can_send 為 false、不能私訊，對話仍保留（fixture 用 postgres 身分，各語句分開）
select tests.logout();
insert into public.connections (user_a_id, user_b_id, purpose) values
  (least(tests.pid('t_alice'), tests.pid('t_blk')), greatest(tests.pid('t_alice'), tests.pid('t_blk')), 'skill'),
  (least(tests.pid('t_alice'), tests.pid('t_blk2')), greatest(tests.pid('t_alice'), tests.pid('t_blk2')), 'skill');
insert into public.messages (sender_id, receiver_id, body, created_at, read_at) values
  (tests.pid('t_blk'), tests.pid('t_alice'), 'k1', '2026-04-05 10:00:00', '2026-04-05 10:01:00'),
  (tests.pid('t_blk2'), tests.pid('t_alice'), 'k2', '2026-04-05 11:00:00', '2026-04-05 11:01:00');
select tests.login_as(tests.pid('t_alice'));
select is((select array_agg((e ->> 'can_send')::boolean order by o) from jsonb_array_elements(public.api_list_conversations()) with ordinality t(e, o)
    where (e -> 'peer' ->> 'id')::bigint in (tests.pid('t_blk'), tests.pid('t_blk2'))), array[true, true], '封鎖前：已連結的兩人 can_send 為 true');
select tests.logout();
insert into public.blocks (blocker_id, blocked_id) values
  (tests.pid('t_alice'), tests.pid('t_blk')),
  (tests.pid('t_blk2'), tests.pid('t_alice'));
select tests.login_as(tests.pid('t_alice'));
select is((select array_agg((e ->> 'can_send')::boolean order by o) from jsonb_array_elements(public.api_list_conversations()) with ordinality t(e, o)
    where (e -> 'peer' ->> 'id')::bigint in (tests.pid('t_blk'), tests.pid('t_blk2'))), array[false, false], '封鎖後（我封鎖他／他封鎖我）：仍已連結，但 can_send 為 false，對話保留');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"hi"}')$q$, tests.pid('t_blk'))), '403:blocked', '已連結但我封鎖對方 → 403 blocked');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"hi"}')$q$, tests.pid('t_blk2'))), '403:blocked', '已連結但對方封鎖我 → 403 blocked');

-- ============================================================
-- 9. DB 約束與 rate limit
-- ============================================================
select tests.logout();
select ok(tests.api_error(format('insert into public.invitations (sender_id, receiver_id, purpose) values (%s, %s, %L)',
    tests.pid('t_alice'), tests.pid('t_carol'), 'skill')) like '23505:%', 'partial unique：同方向第二筆 pending → 23505');
select ok(tests.api_error(format('insert into public.invitations (sender_id, receiver_id, purpose) values (%s, %s, %L)',
    tests.pid('t_carol'), tests.pid('t_alice'), 'skill')) like '23505:%', 'partial unique：反方向第二筆 pending → 23505');
select is(tests.api_error(format('insert into public.invitations (sender_id, receiver_id, purpose, status) values (%s, %s, %L, %L)',
    tests.pid('t_carol'), tests.pid('t_alice'), 'skill', 'declined')), 'ok', '非 pending 的紀錄不受 partial unique 影響');
select ok(tests.api_error(format('insert into public.connections (user_a_id, user_b_id, purpose) values (%s, %s, %L)',
    tests.pid('t_bob'), tests.pid('t_alice'), 'skill')) like '23514:%', 'connections check：a 必須小於 b');

select tests.login_as(tests.pid('t_spam'));
select lives_ok(
  format($q$do $do$ begin for i in 1..30 loop perform public.api_send_message(%s, jsonb_build_object('body', 'm' || i)); end loop; end $do$$q$, tests.pid('t_alice')),
  '1 分鐘內可送 30 則私訊');
select is(tests.api_error(format($q$select public.api_send_message(%s, '{"body":"31"}')$q$, tests.pid('t_alice'))), '429:rate_limited', '第 31 則私訊 → 429 rate_limited');

select tests.login_as(tests.pid('t_inv'));
select lives_ok(
  format($q$do $do$ declare v jsonb; begin for i in 1..60 loop
      v := public.api_send_invitation(jsonb_build_object('receiver_id', %s, 'purpose', 'skill', 'message', ''));
      perform public.api_cancel_invitation((v ->> 'id')::bigint);
    end loop; end $do$$q$, tests.pid('t_alice')),
  '1 小時內可送 60 筆邀請');
select is(tests.api_error(tests.inv_sql(tests.pid('t_alice'))), '429:rate_limited', '第 61 筆邀請 → 429 rate_limited');
select is(tests.scalar(format('select count(*) from public.invitations where sender_id = %s and status = %L', tests.pid('t_inv'), 'pending')), '0', '被 rate limit 擋下的邀請沒有寫入');

select * from finish();
rollback;
