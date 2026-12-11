-- 推播：api_save/delete/status、notify_push、trigger（私訊、邀請、接受）、封鎖不送、訂閱上限、權限
begin;
select plan(45);

select tests.create_user('p_a', '{"nickname":"小愛"}'::jsonb);
select tests.create_user('p_b', '{"nickname":"小比"}'::jsonb);
select tests.create_user('p_c');

create function tests.has_sub(p_endpoint text) returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.push_subscriptions where endpoint = p_endpoint) $$;
create function tests.inv_id(p_receiver text) returns bigint
language sql stable security definer set search_path = '' as $$ select id from public.invitations where receiver_id = tests.pid(p_receiver) $$;
create function tests.nick(p text) returns text
language sql stable security definer set search_path = '' as $$ select nickname from public.profiles where id = tests.pid(p) $$;
create function tests.queued() returns int
language sql stable security definer set search_path = '' as $$ select count(*)::int from net.http_request_queue $$;
create function tests.last_body() returns jsonb
language sql stable security definer set search_path = '' as $$
  select convert_from(body, 'utf8')::jsonb from net.http_request_queue order by id desc limit 1 $$;
create function tests.last_headers() returns jsonb
language sql stable security definer set search_path = '' as $$ select headers from net.http_request_queue order by id desc limit 1 $$;

grant execute on function tests.nick(text), tests.inv_id(text), tests.has_sub(text), tests.queued(), tests.last_body(), tests.last_headers() to anon, authenticated;

-- ---------- 權限 ----------
select ok(not has_table_privilege('authenticated', 'public.push_subscriptions', 'select'), 'authenticated 不能直接讀 push_subscriptions');
select ok(not has_table_privilege('authenticated', 'app.push_config', 'select'), 'authenticated 不能讀 push_config');
select ok(not has_function_privilege('authenticated', 'app.notify_push(bigint,text,text,text)', 'execute'), 'authenticated 不能執行 notify_push');
select ok(not has_function_privilege('anon', 'public.api_push_status()', 'execute'), 'anon 不能呼叫 api_push_status');
select ok((select relrowsecurity from pg_class where oid = 'public.push_subscriptions'::regclass), 'push_subscriptions RLS on');

select tests.login_anon();
select is(tests.api_error($$select public.api_push_status()$$), '42501:permission denied for function api_push_status', 'anon 不能呼叫 → 42501');
select is(tests.api_error($$select public.api_save_push_subscription('https://x.test/e','k','a','')$$), '42501:permission denied for function api_save_push_subscription', 'anon 不能 save → 42501');

-- ---------- 訂閱 ----------
select tests.login_as(tests.pid('p_a'));
select is(public.api_push_status() ->> 'count', '0', '起初 0 筆');
select is(tests.api_error($$select public.api_save_push_subscription('http://x.test/e','k','a','')$$), '422:validation_error', 'endpoint 必須 https');
select is(tests.api_error($$select public.api_save_push_subscription('https://x.test/e',' ','','')$$), '422:validation_error', 'auth 為空 → 422');
select is(tests.api_error(format($$select public.api_save_push_subscription(%L,'k','a','')$$, 'https://x.test/' || repeat('a', 1000))), '422:validation_error', 'endpoint > 1000 → 422');
select is(public.api_save_push_subscription('https://x.test/e1', 'k1', 'a1', 'UA') ->> 'count', '1', '新增 → 1');
select is(public.api_save_push_subscription('https://x.test/e1', 'k1b', 'a1b', 'UA') ->> 'count', '1', '同 endpoint 更新不重複');
select is(public.api_push_status() ->> 'count', '1', 'status = 1');
select tests.login_as(tests.pid('p_b'));
select is(public.api_push_status() ->> 'count', '0', '別人看不到我的訂閱數');
select is(public.api_delete_push_subscription('https://x.test/e1') ->> 'count', '0', '刪別人的 endpoint 不影響');
select tests.login_as(tests.pid('p_a'));
select is(public.api_push_status() ->> 'count', '1', 'p_a 的訂閱仍在');
select is(public.api_delete_push_subscription('https://x.test/e1') ->> 'count', '0', '刪除自己的 → 0');

-- 訂閱搶奪：他人 endpoint + 不同金鑰 → 409；同金鑰（同一瀏覽器換帳號）→ 轉移
select public.api_save_push_subscription('https://x.test/shared', 'ks', 'as', '');
select tests.login_as(tests.pid('p_b'));
select is(tests.api_error($$select public.api_save_push_subscription('https://x.test/shared','other','as','')$$), '409:conflict', '他人 endpoint、p256dh 不同 → 409');
select is(tests.api_error($$select public.api_save_push_subscription('https://x.test/shared','ks','other','')$$), '409:conflict', '他人 endpoint、auth 不同 → 409');
select ok(tests.has_sub('https://x.test/shared'), '被拒後原訂閱仍在');
select is(public.api_save_push_subscription('https://x.test/shared', 'ks', 'as', 'UA2') ->> 'count', '1', '同金鑰換帳號 → 轉移成功');
select is(public.api_delete_push_subscription('https://x.test/shared') ->> 'count', '0', '轉移後歸 p_b');
select tests.login_as(tests.pid('p_a'));

-- 上限 10：存 12 筆只留最新 10 筆
select public.api_save_push_subscription('https://x.test/m' || g, 'k', 'a', '') from generate_series(1, 12) g;
select is(public.api_push_status() ->> 'count', '10', '上限 10 筆');
select ok(not tests.has_sub('https://x.test/m1') and not tests.has_sub('https://x.test/m2'), '最舊的被刪');
select ok(tests.has_sub('https://x.test/m12'), '最新的保留');
select public.api_delete_push_subscription('https://x.test/m' || g) from generate_series(3, 12) g;
select is(public.api_push_status() ->> 'count', '0', '清空');

-- ---------- 未設定 push_config：寫入不受影響、不呼叫 net ----------
select tests.logout();
delete from app.push_config;
delete from net.http_request_queue;
insert into public.connections (user_a_id, user_b_id, purpose)
  values (least(tests.pid('p_a'), tests.pid('p_b')), greatest(tests.pid('p_a'), tests.pid('p_b')), 'course');
select tests.login_as(tests.pid('p_a'));
select public.api_save_push_subscription('https://x.test/a', 'ka', 'aa', '');
select tests.login_as(tests.pid('p_b'));
select public.api_save_push_subscription('https://x.test/b', 'kb', 'ab', '');
select lives_ok(format($$select public.api_send_message(%s, '{"body":"hi"}')$$, tests.pid('p_a')), '未設定時私訊照常寫入');
select is(tests.queued(), 0, '未設定 → 沒有排入請求');

-- ---------- 已設定：私訊 ----------
select tests.logout();
insert into app.push_config (id, function_url, secret) values (1, 'http://localhost:54321/functions/v1/push', 'test-secret');
select tests.login_as(tests.pid('p_b'));
select public.api_send_message(tests.pid('p_a'), jsonb_build_object('body', repeat('字', 80)));
select is(tests.queued(), 1, '設定後私訊 → 排入 1 筆');
select is(tests.last_body() ->> 'title', '小比 傳了訊息', '標題含暱稱');
select is(char_length(tests.last_body() ->> 'body'), 60, '內容截 60 字');
select is(tests.last_body() ->> 'url', '/messages/' || tests.pid('p_b'), 'url 指向寄件者');
select is(tests.last_body() #>> '{subscriptions,0,endpoint}', 'https://x.test/a', '只送給收件者的訂閱');
select is(tests.last_headers() ->> 'x-push-secret', 'test-secret', 'header 帶 x-push-secret');

-- 收件者沒有訂閱 → 不送
select public.api_delete_push_subscription('https://x.test/b');
select tests.login_as(tests.pid('p_a'));
select public.api_send_message(tests.pid('p_b'), '{"body":"x"}');
select is(tests.queued(), 1, '收件者沒訂閱 → 不排入');

-- ---------- 邀請、接受 ----------
select tests.login_as(tests.pid('p_c'));
select public.api_save_push_subscription('https://x.test/c', 'kc', 'ac', '');
select tests.login_as(tests.pid('p_a'));
select public.api_send_invitation(jsonb_build_object('receiver_id', tests.pid('p_c'), 'purpose', 'course'));
select is(tests.queued(), 2, '邀請 → 排入');
select is(tests.last_body() ->> 'title', '小愛 想和你交流', '邀請標題');
select tests.login_as(tests.pid('p_c'));
select public.api_accept_invitation(tests.inv_id('p_c'));
select is(tests.queued(), 3, '接受 → 排入');
select is(tests.last_body() ->> 'url', '/messages/' || tests.pid('p_c'), '接受 url 指向接受者');
select is(tests.last_body() ->> 'title', tests.nick('p_c') || ' 接受了你的邀請', '接受標題');

-- ---------- 封鎖：不送 ----------
select tests.logout();
insert into public.blocks (blocker_id, blocked_id) values (tests.pid('p_a'), tests.pid('p_b'));
insert into public.messages (sender_id, receiver_id, body) values (tests.pid('p_b'), tests.pid('p_a'), 'blocked');
select is(tests.queued(), 3, '封鎖關係的訊息不送');

-- ---------- 停用者不收推播 ----------
select tests.logout();
update public.profiles set is_active = false where id = tests.pid('p_a');
insert into public.messages (sender_id, receiver_id, body) values (tests.pid('p_c'), tests.pid('p_a'), 'to inactive');
select is(tests.queued(), 3, '收件者停用 → 不送');
update public.profiles set is_active = true where id = tests.pid('p_a');
insert into public.messages (sender_id, receiver_id, body) values (tests.pid('p_c'), tests.pid('p_a'), 'to active');
select is(tests.queued(), 4, '收件者恢復啟用 → 照送');

-- ---------- 錯誤被吞掉 ----------
update app.push_config set function_url = 'not a url';
select lives_ok($$insert into public.messages (sender_id, receiver_id, body) values (tests.pid('p_c'), tests.pid('p_a'), 'ok')$$, 'net 失敗不影響寫入');

select * from finish();
rollback;
