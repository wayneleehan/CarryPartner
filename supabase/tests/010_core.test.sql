-- T1：DB 核心（schema、helper、auth trigger、共用 serializer、api_fetch_me）
-- 不依賴 seed；fixture 的 username 一律以 t_ 開頭。
begin;
select plan(182);

-- db reset 之後 seed.sql 會寫入 dev flag；這裡先清掉，確保測試不受 seed 影響（rollback 後 seed 原封不動）。
delete from app.dev_flags;

select tests.create_user('t_alice');
select tests.create_user('t_bob');
select tests.create_user('t_carol');
select tests.create_user('t_dave');

-- ============================================================
-- 1. schema：30 張表、RLS、零直接存取
-- ============================================================
select is(
  (select tests.sorted(array_agg(c.relname::text))
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')),
  tests.sorted(array[
    'profiles','tags','user_tags','invitations','connections','messages','blocks','reports',
    'saved_users','badges','posts','post_tags','post_likes','post_comments','saved_posts',
    'communities','community_tags','community_members','community_join_requests',
    'community_announcements','community_messages','community_goals','goal_items',
    'goal_item_completions','events','event_tags','event_rsvps','calendar_entries','exchange_records',
    'push_subscriptions'
  ]),
  'public 剛好是 30 張表');

select is(
  (select count(*)::int
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity),
  30, '30 張 public 表都開啟 RLS');

select is((select relrowsecurity from pg_class where oid = 'app.rate_events'::regclass), true, 'app.rate_events 開啟 RLS');
select is((select relrowsecurity from pg_class where oid = 'app.dev_flags'::regclass), true, 'app.dev_flags 開啟 RLS');

select is(has_table_privilege('anon', 'public.profiles', 'select,insert,update,delete'), false, 'anon 對 profiles 無任何權限');
select is(has_table_privilege('authenticated', 'public.profiles', 'select,insert,update,delete'), false, 'authenticated 對 profiles 無任何權限');
select is(has_sequence_privilege('authenticated', pg_get_serial_sequence('public.profiles', 'id'), 'usage,select,update'), false, 'authenticated 對 identity sequence 無權限');

-- 之後新增的表也不會自動授權給 anon／authenticated（default privileges 已收回）
create table public.t_probe (id int);
select is(has_table_privilege('anon', 'public.t_probe', 'select,insert,update,delete'), false, '新表 default privileges：anon 無權限');
select is(has_table_privilege('authenticated', 'public.t_probe', 'select,insert,update,delete'), false, '新表 default privileges：authenticated 無權限');

-- 之後新增的函式不會自動給 PUBLIC execute（全域 default privileges 已收回）
create function app.t_probe_fn() returns int language sql as 'select 1';
select is(has_function_privilege('anon', 'app.t_probe_fn()', 'execute'), false, '新函式 default privileges：anon 不能執行');
select is(has_function_privilege('authenticated', 'app.t_probe_fn()', 'execute'), false, '新函式 default privileges：authenticated 不能執行（app schema 有 USAGE，更要擋）');

-- ============================================================
-- 2. 時間與錯誤 helper
-- ============================================================
select is(app.now_tpe(), (now() at time zone 'Asia/Taipei')::timestamp(0), 'now_tpe = 台北當地時間（秒）');
select is(pg_typeof(app.now_tpe())::text, 'timestamp without time zone', 'now_tpe 型別為 timestamp without time zone');
select ok(to_jsonb(app.now_tpe())::text ~ '^"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}"$', 'to_jsonb(now_tpe) 為 YYYY-MM-DDTHH:MM:SS');
select is((select created_at from public.profiles where username = 't_alice'), app.now_tpe(), 'profiles.created_at 預設 now_tpe');

select is(
  tests.api_error($$select app.fail(409, 'invitation_pending', '已有待回覆的邀請')$$),
  '409:invitation_pending', 'app.fail → 狀態碼:錯誤碼');
select is(tests.api_error($$select 1$$), 'ok', 'api_error 沒拋錯回 ok');

-- ============================================================
-- 3. auth trigger：handle_new_user
-- ============================================================
select is((select school from public.profiles where username = 't_alice'), '', '新 profile school 預設空字串');
select is((select nickname from public.profiles where username = 't_alice'), 't_alice', 'nickname 取 full_name');
select is((select is_active from public.profiles where username = 't_alice'), true, '新 profile is_active=true');
-- username 不從 email 推導（隱私）：有 raw_app_meta_data.username 就照用，否則 u_ + 8 碼隨機 hex。
select tests.create_user('t_u1', '{"email":"B12345678@school.edu.tw"}');
select is((select username from tests.by_email('B12345678@school.edu.tw')), 't_u1', 'username：指定 app_metadata.username 時照用（不理 email）');
select tests.create_user('t_r1', '{"email":"B12345678@gmail.com","no_username":true}');
select tests.create_user('t_r2', '{"email":"b12345678@school.edu.tw","no_username":true}');
select ok(
  (select username ~ '^u_[0-9a-f]{8}$' from tests.by_email('B12345678@gmail.com')),
  'username：沒指定時產生 u_ + 8 碼小寫 hex');
select ok(
  (select position('b12345678' in username) = 0 from tests.by_email('B12345678@gmail.com')),
  'username 不含 email local part（避免洩漏學號）');
select isnt(
  (select username from tests.by_email('B12345678@gmail.com')),
  (select username from tests.by_email('b12345678@school.edu.tw')),
  'username：相同 local part 的兩個帳號得到不同的隨機名稱（任何網域的 Google 帳號都能建立）');
select is(
  (select nickname from tests.by_email('B12345678@gmail.com')),
  't_r1', 'nickname：取 full_name，與 username 無關');
select ok(
  tests.api_error($$select tests.create_user('t_dup', '{"email":"t_dup2@example.test","no_username":true}')$$) = 'ok'
  and tests.api_error($$select tests.create_user('t_alice', '{"email":"another@example.test"}')$$) like '23505:%',
  'username：app_metadata.username 重複 → 整個建立失敗（唯一約束）');
select is(
  tests.api_error($$select tests.create_user('Bad Name!', '{"email":"badname@example.test"}')$$),
  'P0001:invalid_username', 'username：app_metadata.username 格式不符 → 拒絕');
select tests.create_user('t_n1', '{"nickname":"  Bob 小明  "}');
select is((select nickname from tests.by_email('t_n1@example.test')), 'Bob 小明', 'nickname strip');
select tests.create_user('t_n2', jsonb_build_object('nickname', repeat('長', 40)));
select is((select char_length(nickname) from tests.by_email('t_n2@example.test')), 30, 'nickname 截到 30 字');
select tests.create_user('t_n3', '{"nickname":"   "}');
select is((select nickname from tests.by_email('t_n3@example.test')), 't_n3', 'nickname 空白 → 用 username');
select tests.create_user('t_n4', '{"avatar_url":"https://lh3.googleusercontent.com/a/x"}');
select is((select avatar_url from tests.by_email('t_n4@example.test')), 'https://lh3.googleusercontent.com/a/x', 'avatar_url 取自 metadata');
select ok(
  (select avatar_url is null from public.profiles where username = 't_alice'), '沒有 avatar_url 時為 null');

-- ============================================================
-- 4. guard trigger：只有 Google（或 dev flag）能建立 auth.users
-- ============================================================
select is(
  tests.api_error($$select tests.create_user('t_mail', '{"provider":"email"}')$$),
  'P0001:provider_not_allowed', 'email provider（無 dev flag）被 guard trigger 拒絕');
select is(
  (select count(*)::bigint from auth.users where email = 't_mail@example.test'), 0::bigint, '被拒絕的帳號沒有留下 auth.users');

insert into app.dev_flags values ('allow_password_login', true);
select is(
  tests.create_user('t_devuser', '{"provider":"email","seed_profile_id":777001}'),
  777001::bigint, 'dev flag 開啟：email 帳號可建立，且以 seed_profile_id 指定 profile id');
update app.dev_flags set enabled = false;
select is(
  tests.api_error($$select tests.create_user('t_mail2', '{"provider":"email"}')$$),
  'P0001:provider_not_allowed', 'dev flag enabled=false 仍拒絕 email provider');
update app.dev_flags set enabled = true;
select is(
  tests.api_error($$select tests.create_user('t_realmail', '{"provider":"email","email":"real.person@gmail.com"}')$$),
  'P0001:provider_not_allowed', 'dev flag 開啟：非 @example.test 的 email 帳號仍被 guard trigger 拒絕');
select is(
  tests.api_error($$select tests.create_user('t_trickmail', '{"provider":"email","email":"a@gmail.com@example.test"}')$$),
  'P0001:provider_not_allowed', 'dev flag 開啟：a@gmail.com@example.test 這類偽裝 email 被拒絕');
select is(
  (select count(*)::bigint from auth.users where email in ('real.person@gmail.com', 'a@gmail.com@example.test')), 0::bigint, '被拒絕的真實 email 沒有留下 auth.users');
select is(
  tests.api_error($$select tests.create_user('t_upmail', '{"provider":"email","email":"T_UpMail@Example.Test"}')$$),
  'ok', 'dev flag 開啟：@Example.Test（大小寫不拘）可建立');
update app.dev_flags set enabled = false;
select isnt(
  tests.create_user('t_noflag', '{"seed_profile_id":777002}'),
  777002::bigint, '沒有 dev flag 時 seed_profile_id 被忽略');
delete from app.dev_flags;

-- ============================================================
-- 5. require_me／api_fetch_me
-- ============================================================
select tests.logout();
select is(tests.api_error('select public.api_fetch_me()'), '401:unauthorized', '沒有 JWT → 401 unauthorized');

select tests.login_anon();
select ok(tests.api_error('select public.api_fetch_me()') like '42501:%', 'anon 不能 execute api_fetch_me');
select ok(tests.api_error('select app.current_profile_id()') like '42501:%', 'anon 不能使用 app schema');
select tests.logout();

-- JWT 的使用者不存在於 auth.users
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000aa","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);
set local role authenticated;
select is(tests.api_error('select public.api_fetch_me()'), '401:unauthorized', 'auth.users 已無此人（例如帳號被刪）→ 401 unauthorized');
select tests.logout();

-- 被停權或軟刪除的 auth 帳號
select tests.create_user('t_banned');
update auth.users set banned_until = now() + interval '1 day' where email = 't_banned@example.test';
select tests.login_as(tests.pid('t_banned'));
select is(tests.api_error('select public.api_fetch_me()'), '403:provider_not_allowed', 'banned_until 在未來 → 403');
select tests.logout();
update auth.users set banned_until = now() - interval '1 day' where email = 't_banned@example.test';
select tests.login_as(tests.pid('t_banned'));
select is(tests.api_error('select public.api_fetch_me()'), 'ok', 'banned_until 已過期 → 可登入');
select tests.logout();
select tests.create_user('t_deleted');
update auth.users set deleted_at = now() where email = 't_deleted@example.test';
select tests.login_as(tests.pid('t_deleted'));
select is(tests.api_error('select public.api_fetch_me()'), '403:provider_not_allowed', 'deleted_at 有值 → 403');
select tests.logout();

-- provider 檢查優先於 profile 檢查；未驗證 email 視同不允許
select tests.create_user('t_unconf', '{"confirmed":false}');
select tests.login_as(tests.pid('t_unconf'));
select is(tests.api_error('select public.api_fetch_me()'), '403:provider_not_allowed', 'email 未驗證 → 403');
select tests.logout();

-- dev flag 移除後，非 Google 帳號即使已存在也拿不到資料
insert into app.dev_flags values ('allow_password_login', true);
select tests.create_user('t_devmail', '{"provider":"email"}');
select tests.login_as(tests.pid('t_devmail'));
select is(tests.api_error('select public.api_fetch_me()'), 'ok', 'dev flag 開啟時 seed 帳號可取得 Me');
reset role;
delete from app.dev_flags;
set local role authenticated;
select is(tests.api_error('select public.api_fetch_me()'), '403:provider_not_allowed', 'dev flag 移除後 → 403 provider_not_allowed');
select tests.logout();

-- dev flag 開著，但 email 不是 @example.test 的非 Google 帳號（例如 seed 誤套用到雲端後被改 email）也不放行
insert into app.dev_flags values ('allow_password_login', true);
select tests.create_user('t_devreal', '{"provider":"email"}');
update auth.users set email = 'real.person2@gmail.com' where email = 't_devreal@example.test';
select tests.login_as(tests.pid('t_devreal'));
select is(tests.api_error('select public.api_fetch_me()'), '403:provider_not_allowed', 'dev flag 開啟但 email 非 @example.test → 403');
select tests.logout();
delete from app.dev_flags;

-- 有 auth 帳號但沒有 profile
select tests.create_user('t_noprof');
select tests.login_as(tests.pid('t_noprof'));
reset role;
delete from public.profiles where username = 't_noprof';
set local role authenticated;
select is(tests.api_error('select public.api_fetch_me()'), '401:profile_missing', '無 profile → 401 profile_missing');
select tests.logout();

-- 停用的帳號
select tests.create_user('t_inactive', '{"is_active":false}');
select tests.login_as(tests.pid('t_inactive'));
select is(tests.api_error('select public.api_fetch_me()'), '401:unauthorized', 'is_active=false → 401 unauthorized');
select tests.logout();

-- 正常登入
select tests.login_as(tests.pid('t_alice'));
select is(
  tests.keys(public.api_fetch_me()),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade',
                     'email','bio','collab_modes','time_slots','created_at','profile_completed','is_admin']),
  'api_fetch_me 的 key 集合 = Me（14 個）');
select is((public.api_fetch_me() ->> 'id')::bigint, tests.pid('t_alice'), 'Me.id 為整數 profile id');
select is(public.api_fetch_me() ->> 'username', 't_alice', 'Me.username');
select is(public.api_fetch_me() ->> 'email', 't_alice@example.test', 'Me.email 取自 auth.users');
select is(public.api_fetch_me() ->> 'school', '', 'Me.school 預設空字串');
select is(public.api_fetch_me() -> 'avatar_url', 'null'::jsonb, 'Me.avatar_url 為 JSON null');
select is(public.api_fetch_me() -> 'collab_modes', '[]'::jsonb, 'Me.collab_modes 預設 []');
select is(public.api_fetch_me() -> 'profile_completed', 'false'::jsonb, 'Me.profile_completed 預設 false');
select ok((public.api_fetch_me() ->> 'created_at') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$', 'Me.created_at 格式');

-- 登入後仍然不能直接碰表或 app 內部函式
select ok(tests.api_error('select count(*) from public.profiles') like '42501:%', 'authenticated 不能直接 select profiles');
select ok(tests.api_error('select count(*) from app.dev_flags') like '42501:%', 'authenticated 不能讀 app.dev_flags');
select ok(tests.api_error('select count(*) from app.rate_events') like '42501:%', 'authenticated 不能讀 app.rate_events');
select ok(tests.api_error($$select app.fail(400, 'x', 'y')$$) like '42501:%', 'authenticated 不能呼叫 app.fail');
select ok(tests.api_error('select app.require_me()') like '42501:%', 'authenticated 不能直接呼叫 app.require_me');
select is(app.current_profile_id(), tests.pid('t_alice'), 'app.current_profile_id() 回傳自己的 profile id');
select is(app.is_allowed_auth_user(), true, 'app.is_allowed_auth_user()（無參數，依 auth.uid()）= true');
select ok(tests.api_error('select app.is_allowed_auth_user(auth.uid())') like '42501:%', 'authenticated 不能呼叫 uuid 版 is_allowed_auth_user（不當帳號狀態 oracle）');
select tests.logout();

-- ============================================================
-- 6. 標籤與 profile_completed
-- ============================================================
select app.resolve_tag('course', 'Calculus', tests.pid('t_alice'));
select is(
  app.resolve_tag('course', 'Calculus', tests.pid('t_alice')),
  app.resolve_tag('course', '  calculus ', tests.pid('t_bob')),
  'resolve_tag：同 category 不分大小寫、strip 後視為同一個標籤');
select isnt(
  app.resolve_tag('skill', 'Calculus', tests.pid('t_alice')),
  app.resolve_tag('course', 'Calculus', tests.pid('t_alice')),
  'resolve_tag：不同 category 是不同標籤');
select is(
  (select t.name || '/' || t.name_key || '/' || t.created_by::text from public.tags t
    where t.id = app.resolve_tag('course', 'Calculus', null)),
  'Calculus/calculus/' || tests.pid('t_alice')::text, 'resolve_tag：保留第一次的名稱與建立者，name_key 為小寫');
select is(tests.api_error($$select app.resolve_tag('course', '   ', null)$$), '422:invalid_tag_name', 'resolve_tag：空名稱');
select is(tests.api_error(format('select app.resolve_tag(%L, %L, null)', 'course', repeat('a', 41))), '422:invalid_tag_name', 'resolve_tag：超過 40 字');
select is(tests.api_error(format('select app.resolve_tag(%L, %L, null)', 'course', repeat('a', 40))), 'ok', 'resolve_tag：剛好 40 字可以');
select is(tests.api_error($$select app.resolve_tag('nope', 'x', null)$$), '422:invalid_tag_category', 'resolve_tag：類別不合法');

select is(
  array_length(app.resolve_tag_inputs(
    '[{"name":"R1","category":"course"},{"name":" r1 ","category":"course"},{"name":"R2","category":"skill"}]'::jsonb,
    array['course','skill'], tests.pid('t_alice')), 1),
  2, 'resolve_tag_inputs：去重後回傳 2 個 id');
select is(
  tests.api_error($$select app.resolve_tag_inputs('[{"name":"R1","category":"trait"}]'::jsonb, array['course','skill'], null)$$),
  '422:invalid_tag_category', 'resolve_tag_inputs：類別不在 allowed');
select is(
  tests.api_error($$select app.resolve_tag_inputs('[{"name":" ","category":"nope"}]'::jsonb, array['course'], null)$$),
  '422:invalid_tag_name', 'resolve_tag_inputs：名稱檢查先於類別檢查');
select is(
  tests.api_error(format($f$select app.resolve_tag_inputs(%L::jsonb, array['course'], null)$f$,
    (select jsonb_agg(jsonb_build_object('name', 'n' || g, 'category', 'course'))::text from generate_series(1, 11) g))),
  '422:too_many_tags', 'resolve_tag_inputs：超過 10 個');
select is(
  tests.api_error(format($f$select app.resolve_tag_inputs(%L::jsonb, array['course'], null)$f$,
    (select jsonb_agg(jsonb_build_object('name', 'n' || g, 'category', 'course'))::text from generate_series(1, 10) g))),
  'ok', 'resolve_tag_inputs：剛好 10 個可以');

update public.profiles set school = 'NTU', department = '資管', grade = '大二' where username = 't_alice';
select is(app.profile_completed(tests.pid('t_alice')), false, 'profile_completed：沒有標籤 → false');
insert into public.user_tags (user_id, tag_id, kind)
  values (tests.pid('t_alice'), app.resolve_tag('trait', 'pc_trait', null), 'have');
select is(app.profile_completed(tests.pid('t_alice')), false, 'profile_completed：只有 trait 的 have → false');
insert into public.user_tags (user_id, tag_id, kind)
  values (tests.pid('t_alice'), app.resolve_tag('course', 'pc_have', null), 'have');
select is(app.profile_completed(tests.pid('t_alice')), false, 'profile_completed：有 have 但沒有 want／need → false');
insert into public.user_tags (user_id, tag_id, kind)
  values (tests.pid('t_alice'), app.resolve_tag('need', 'pc_need', null), 'want');
select is(app.profile_completed(tests.pid('t_alice')), true, 'profile_completed：need 類別的 want 算數 → true');
update public.profiles set grade = '' where username = 't_alice';
select is(app.profile_completed(tests.pid('t_alice')), false, 'profile_completed：grade 為空 → false');
select is(app.me_json(tests.pid('t_alice')) -> 'profile_completed', 'false'::jsonb, 'me_json.profile_completed 跟著變');
select ok(app.me_json(-1) is null, 'me_json：不存在的 id → null');

-- ============================================================
-- 7. 關係與可見性 helper
-- ============================================================
insert into public.blocks (blocker_id, blocked_id) values (tests.pid('t_alice'), tests.pid('t_bob'));
select is(app.is_blocked_either(tests.pid('t_alice'), tests.pid('t_bob')), true, 'is_blocked_either：blocker→blocked');
select is(app.is_blocked_either(tests.pid('t_bob'), tests.pid('t_alice')), true, 'is_blocked_either：雙向');
select is(app.is_blocked_either(tests.pid('t_alice'), tests.pid('t_carol')), false, 'is_blocked_either：無封鎖');

select is(app.connection_status(tests.pid('t_alice'), tests.pid('t_alice')), 'self', 'connection_status：self');
select is(app.connection_status(tests.pid('t_bob'), tests.pid('t_carol')), 'none', 'connection_status：none');
insert into public.invitations (sender_id, receiver_id, purpose, message)
  values (tests.pid('t_bob'), tests.pid('t_carol'), 'skill', 'hi');
select is(app.connection_status(tests.pid('t_bob'), tests.pid('t_carol')), 'pending_sent', 'connection_status：pending_sent');
select is(app.connection_status(tests.pid('t_carol'), tests.pid('t_bob')), 'pending_received', 'connection_status：pending_received');
select is(
  (app.pending_invitation_between(tests.pid('t_carol'), tests.pid('t_bob'))).sender_id,
  tests.pid('t_bob'), 'pending_invitation_between：任一方向');
select ok((app.pending_invitation_between(tests.pid('t_alice'), tests.pid('t_dave'))).id is null, 'pending_invitation_between：沒有 → null');
insert into public.connections (user_a_id, user_b_id, purpose)
  values (least(tests.pid('t_alice'), tests.pid('t_dave')), greatest(tests.pid('t_alice'), tests.pid('t_dave')), 'skill');
select is(app.connection_status(tests.pid('t_dave'), tests.pid('t_alice')), 'connected', 'connection_status：connected');
select is(app.is_connected(tests.pid('t_alice'), tests.pid('t_dave')), true, 'is_connected：a,b');
select is(app.is_connected(tests.pid('t_dave'), tests.pid('t_alice')), true, 'is_connected：b,a');
select is(app.is_connected(tests.pid('t_alice'), tests.pid('t_carol')), false, 'is_connected：未連結');

-- 約束
select ok(
  tests.api_error(format('insert into public.connections (user_a_id, user_b_id, purpose) values (%s, %s, %L)',
    greatest(tests.pid('t_alice'), tests.pid('t_carol')), least(tests.pid('t_alice'), tests.pid('t_carol')), 'skill')) like '23514:%',
  'connections：user_a_id < user_b_id');
select ok(
  tests.api_error(format('insert into public.invitations (sender_id, receiver_id, purpose) values (%s, %s, %L)',
    tests.pid('t_carol'), tests.pid('t_bob'), 'skill')) like '23505:%',
  'invitations：同一對使用者（不分方向）最多一筆 pending');
select is(
  tests.api_error(format('insert into public.invitations (sender_id, receiver_id, purpose, status) values (%s, %s, %L, %L)',
    tests.pid('t_carol'), tests.pid('t_bob'), 'skill', 'declined')), 'ok',
  'invitations：非 pending 的歷史紀錄不受限');
select ok(tests.api_error($$update public.profiles set username = 'Ab' where username = 't_alice'$$) like '23514:%', 'profiles.username 格式檢查');
select ok(
  tests.api_error(format('insert into public.posts (author_id, category, subcategory, title, body, headcount) values (%s, %L, %L, %L, %L, 51)',
    tests.pid('t_alice'), 'recruit', 'x', 't', 'b')) like '23514:%', 'posts.headcount 1–50');
select ok(
  tests.api_error(format('insert into public.communities (name, category, description, invite_code, creator_id, max_members) values (%L, %L, %L, %L, %s, 1)',
    'x', 'skill', '', 'zzz', tests.pid('t_alice'))) like '23514:%', 'communities.max_members 2–500');

select ok(
  tests.api_error(format('insert into public.reports (reporter_id, target_user_id, reason, detail) values (%s, %s, %L, repeat(%L, 2001))',
    tests.pid('t_alice'), tests.pid('t_bob'), 'spam', 'x')) like '23514:%', 'reports.detail ≤ 2000');
select ok(
  tests.api_error(format('insert into public.calendar_entries (user_id, title, kind, start_at, end_at, note) values (%s, %L, %L, app.now_tpe(), app.now_tpe() + interval %L, repeat(%L, 2001))',
    tests.pid('t_alice'), 't', 'study', '1 hour', 'x')) like '23514:%', 'calendar_entries.note ≤ 2000');

-- 社群與活動
insert into public.communities (name, category, description, visibility, invite_code, creator_id) values
  ('c_pub', 'skill', '', 'public', 'invpub01', tests.pid('t_alice')),
  ('c_priv', 'skill', '', 'private', 'invpriv1', tests.pid('t_alice'));
insert into public.community_members (community_id, user_id, role)
  select c.id, tests.pid('t_alice'), 'owner' from public.communities c where c.name in ('c_pub', 'c_priv');
insert into public.community_members (community_id, user_id, role)
  select c.id, tests.pid('t_bob'), 'member' from public.communities c where c.name = 'c_priv';
insert into public.community_members (community_id, user_id, role)
  select c.id, tests.pid('t_carol'), 'admin' from public.communities c where c.name = 'c_priv';

select is(app.member_role((select id from public.communities where name = 'c_priv'), tests.pid('t_alice')), 'owner', 'member_role：owner');
select is(app.member_role((select id from public.communities where name = 'c_priv'), tests.pid('t_carol')), 'admin', 'member_role：admin');
select ok(app.member_role((select id from public.communities where name = 'c_priv'), tests.pid('t_dave')) is null, 'member_role：非成員 → null');
select is(app.is_member((select id from public.communities where name = 'c_priv'), tests.pid('t_bob')), true, 'is_member：成員');
select is(app.is_member((select id from public.communities where name = 'c_priv'), tests.pid('t_dave')), false, 'is_member：非成員');
select is(app.is_community_admin((select id from public.communities where name = 'c_priv'), tests.pid('t_alice')), true, 'is_community_admin：owner');
select is(app.is_community_admin((select id from public.communities where name = 'c_priv'), tests.pid('t_carol')), true, 'is_community_admin：admin');
select is(app.is_community_admin((select id from public.communities where name = 'c_priv'), tests.pid('t_bob')), false, 'is_community_admin：member 不是');
select ok(
  tests.api_error(format('insert into public.community_members (community_id, user_id, role) values (%s, %s, %L)',
    (select id from public.communities where name = 'c_priv'), tests.pid('t_dave'), 'owner')) like '23505:%',
  'community_members：每個社群恰一個 owner');
select is(app.can_view_community_content((select id from public.communities where name = 'c_pub'), tests.pid('t_dave')), true, '公開社群內容：非成員可看');
select is(app.can_view_community_content((select id from public.communities where name = 'c_priv'), tests.pid('t_dave')), false, '私密社群內容：非成員不可看');
select is(app.can_view_community_content((select id from public.communities where name = 'c_priv'), tests.pid('t_bob')), true, '私密社群內容：成員可看');
select is(app.can_view_community_content(-1, tests.pid('t_bob')), false, '不存在的社群 → false');

insert into public.events (community_id, host_id, title, event_type, start_at, end_at)
  select null::bigint, tests.pid('t_alice'), 'e_solo', 'study', app.now_tpe() + interval '1 day', app.now_tpe() + interval '2 days';
insert into public.events (community_id, host_id, title, event_type, start_at, end_at)
  select c.id, tests.pid('t_alice'), 'e_pub', 'study', app.now_tpe() + interval '1 day', app.now_tpe() + interval '2 days'
  from public.communities c where c.name = 'c_pub';
insert into public.events (community_id, host_id, title, event_type, start_at, end_at)
  select c.id, tests.pid('t_alice'), 'e_priv', 'study', app.now_tpe() + interval '1 day', app.now_tpe() + interval '2 days'
  from public.communities c where c.name = 'c_priv';
select is(app.can_view_event((select id from public.events where title = 'e_solo'), tests.pid('t_dave')), true, '獨立活動：任何人可見');
select is(app.can_view_event((select id from public.events where title = 'e_pub'), tests.pid('t_dave')), true, '公開社群活動：任何人可見');
select is(app.can_view_event((select id from public.events where title = 'e_priv'), tests.pid('t_bob')), true, '私密社群活動：成員可見');
select is(app.can_view_event((select id from public.events where title = 'e_priv'), tests.pid('t_dave')), false, '私密社群活動：非成員不可見');
select is(app.can_view_event(-1, tests.pid('t_dave')), false, '不存在的活動 → false');
select ok(
  tests.api_error(format('insert into public.events (host_id, title, event_type, start_at, end_at) values (%s, %L, %L, app.now_tpe(), app.now_tpe())',
    tests.pid('t_alice'), 'bad', 'study')) like '23514:%', 'events：end_at > start_at');

-- ============================================================
-- 8. 輸入驗證、分頁、rate limit、廣播
-- ============================================================
select is(app.req_text('{"t":"  hi  "}', 't', 10), 'hi', 'req_text：strip');
select is(app.req_text('{"t":"中文字"}', 't', 3), '中文字', 'req_text：以字元數計長度');
select is(tests.api_error($$select app.req_text('{"t":"   "}', 't', 10)$$), '422:validation_error', 'req_text：空白 → 422');
select is(tests.api_error($$select app.req_text('{}', 't', 10)$$), '422:validation_error', 'req_text：缺欄位 → 422');
select is(tests.api_error($$select app.req_text('{"t":5}', 't', 10)$$), '422:validation_error', 'req_text：非字串 → 422');
select is(tests.api_error($$select app.req_text('{"t":"abcdef"}', 't', 5)$$), '422:validation_error', 'req_text：超過上限 → 422');
select is(app.req_text('{"t":"  "}', 't', 5, true), '', 'req_text：allow_empty 回傳空字串');
select is(app.req_text('{}', 't', 5, true), '', 'req_text：allow_empty 缺欄位回傳空字串');

select is((app.page_args('{}'::jsonb)).page, 1, 'page_args：預設 page=1');
select is((app.page_args('{}'::jsonb)).page_size, 20, 'page_args：預設 page_size=20');
select is((app.page_args(null)).page_size, 20, 'page_args：null query');
select is((app.page_args('{"page":0,"page_size":0}'::jsonb)).page, 1, 'page_args：page 夾到 1');
select is((app.page_args('{"page":0,"page_size":0}'::jsonb)).page_size, 1, 'page_args：page_size 夾到 1');
select is((app.page_args('{"page":"3","page_size":"999"}'::jsonb)).page, 3, 'page_args：字串數字');
select is((app.page_args('{"page":"3","page_size":"999"}'::jsonb)).page_size, 50, 'page_args：page_size 夾到 50');
select is(app.page_json('[1]'::jsonb, 5, 0, 0), '{"items":[1],"total":5,"page":1,"page_size":1}'::jsonb, 'page_json：夾值與形狀');
select is(app.page_json(null, 0, 2, 100), '{"items":[],"total":0,"page":2,"page_size":50}'::jsonb, 'page_json：items null → []，page_size 上限 50');

select app.rate_limit(tests.pid('t_alice'), 'rl', 3, interval '1 hour');
select app.rate_limit(tests.pid('t_alice'), 'rl', 3, interval '1 hour');
select lives_ok(format('select app.rate_limit(%s, %L, 3, interval %L)', tests.pid('t_alice'), 'rl', '1 hour'), 'rate_limit：第 3 次仍可');
select is(
  tests.api_error(format('select app.rate_limit(%s, %L, 3, interval %L)', tests.pid('t_alice'), 'rl', '1 hour')),
  '429:rate_limited', 'rate_limit：第 N+1 次 → 429');
select is(
  tests.api_error(format('select app.rate_limit(%s, %L, 3, interval %L)', tests.pid('t_alice'), 'rl_other', '1 hour')),
  'ok', 'rate_limit：不同 key 各自計算');
select is(
  tests.api_error(format('select app.rate_limit(%s, %L, 3, interval %L)', tests.pid('t_bob'), 'rl', '1 hour')),
  'ok', 'rate_limit：不同使用者各自計算');
insert into app.rate_events (profile_id, key, at)
  select tests.pid('t_carol'), 'rl_old', now() - interval '2 hours' from generate_series(1, 3);
select is(
  tests.api_error(format('select app.rate_limit(%s, %L, 3, interval %L)', tests.pid('t_carol'), 'rl_old', '1 hour')),
  'ok', 'rate_limit：視窗外的紀錄不計入');

-- Step 4 spike：本機 CLI 的 realtime.send 可用
select ok(to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null, 'spike：realtime.send(jsonb,text,text,boolean) 存在');
select lives_ok($$select realtime.send('{}'::jsonb, 'x', 'user:0', true)$$, 'spike：realtime.send 可呼叫（真實函式只對失敗發 WARNING，所以上一條才是存在性檢查）');
select app.broadcast(array[tests.pid('t_alice'), tests.pid('t_bob'), tests.pid('t_alice')], 'dm.new', '{"a":1}'::jsonb);
select is(
  (select count(*)::int from realtime.messages m where m.topic = 'user:' || tests.pid('t_alice') and m.event = 'dm.new'),
  1, 'broadcast：寫入 user:<id> 頻道，重複 id 只送一次');
select is(
  (select count(*)::int from realtime.messages m where m.topic = 'user:' || tests.pid('t_bob') and m.event = 'dm.new'),
  1, 'broadcast：每位收件者一則');
select lives_ok($$select app.broadcast(null, 'x', '{}'::jsonb)$$, 'broadcast：null 陣列不報錯');
select lives_ok($$select app.broadcast('{}'::bigint[], 'x', '{}'::jsonb)$$, 'broadcast：空陣列不報錯');

-- ============================================================
-- 9. 共用 serializer
-- ============================================================
insert into public.messages (sender_id, receiver_id, body, read_at) values
  (tests.pid('t_bob'), tests.pid('t_alice'), 'm1', null),
  (tests.pid('t_bob'), tests.pid('t_alice'), 'm2', app.now_tpe()),
  (tests.pid('t_carol'), tests.pid('t_alice'), 'm3', null),
  (tests.pid('t_alice'), tests.pid('t_bob'), 'm4', null);
select is(app.unread_total(tests.pid('t_alice')), 2, 'unread_total：只算寄給我且未讀');
select is(app.unread_total(tests.pid('t_dave')), 0, 'unread_total：沒有未讀 → 0');

select is(
  tests.keys(app.user_summary(tests.pid('t_alice'))),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade']),
  'user_summary key 集合 = UserSummary');
select is(app.user_summary(tests.pid('t_alice')) ->> 'school', 'NTU', 'user_summary 值');
select ok(app.user_summary(-1) is null, 'user_summary：不存在 → null');

select is(app.tag_refs(null), '[]'::jsonb, 'tag_refs：null → []');
select is(app.tag_refs('{}'::bigint[]), '[]'::jsonb, 'tag_refs：空陣列 → []');
select is(
  tests.keys(app.tag_refs(array[app.resolve_tag('course', 'Calculus', null)]) -> 0),
  tests.sorted(array['id','name','category']), 'tag_refs 元素 key 集合 = TagRef');
select app.resolve_tag('course', 'zz_second', null);
select app.resolve_tag('course', 'aa_first', null);
select is(
  tests.tag_names(app.tag_refs(array[
    app.resolve_tag('course', 'zz_second', null), app.resolve_tag('course', 'aa_first', null)])),
  array['zz_second', 'aa_first'], 'tag_refs：依 tag id 遞增（不是依名稱或輸入順序）');

-- user_card：分組規則與 mock serializers/people.ts 相同
select app.resolve_tag('course', 'hv_course', null);
select app.resolve_tag('skill', 'hv_skill', null);
select app.resolve_tag('trait', 'trait1', null);
select app.resolve_tag('interest', 'want_interest', null);
select app.resolve_tag('need', 'need1', null);
insert into public.user_tags (user_id, tag_id, kind) values
  (tests.pid('t_bob'), app.resolve_tag('course', 'hv_course', null), 'have'),
  (tests.pid('t_bob'), app.resolve_tag('skill', 'hv_skill', null), 'have'),
  (tests.pid('t_bob'), app.resolve_tag('trait', 'trait1', null), 'have'),
  (tests.pid('t_bob'), app.resolve_tag('interest', 'want_interest', null), 'want'),
  (tests.pid('t_bob'), app.resolve_tag('need', 'need1', null), 'want'),
  (tests.pid('t_bob'), app.resolve_tag('course', 'hv_course', null), 'want');
update public.profiles set collab_modes = '{online,group}', time_slots = '{flexible}' where username = 't_bob';
select is(
  tests.keys(app.user_card(tests.pid('t_alice'), tests.pid('t_bob'))),
  tests.sorted(array['id','username','nickname','avatar_url','school','department','grade',
                     'have_tags','want_tags','trait_tags','need_tags','collab_modes','time_slots',
                     'match','is_saved','connection_status']),
  'user_card key 集合 = UserCard（16 個）');
select is(tests.tag_names(app.user_card(tests.pid('t_alice'), tests.pid('t_bob')) -> 'have_tags'), array['hv_course','hv_skill'], 'user_card.have_tags：非 trait 的 have');
select is(tests.tag_names(app.user_card(tests.pid('t_alice'), tests.pid('t_bob')) -> 'want_tags'), array['hv_course','want_interest'], 'user_card.want_tags：非 need 的 want（同一標籤可同時 have 與 want）');
select is(tests.tag_names(app.user_card(tests.pid('t_alice'), tests.pid('t_bob')) -> 'trait_tags'), array['trait1'], 'user_card.trait_tags');
select is(tests.tag_names(app.user_card(tests.pid('t_alice'), tests.pid('t_bob')) -> 'need_tags'), array['need1'], 'user_card.need_tags');
select is(app.user_card(tests.pid('t_alice'), tests.pid('t_bob')) -> 'match', 'null'::jsonb, 'user_card.match = null');
select is(app.user_card(tests.pid('t_alice'), tests.pid('t_bob')) -> 'collab_modes', '["online","group"]'::jsonb, 'user_card.collab_modes 保留順序');
select is(app.user_card(tests.pid('t_alice'), tests.pid('t_bob')) -> 'is_saved', 'false'::jsonb, 'user_card.is_saved 預設 false');
insert into public.saved_users (user_id, target_id) values (tests.pid('t_alice'), tests.pid('t_bob'));
select is(app.user_card(tests.pid('t_alice'), tests.pid('t_bob')) -> 'is_saved', 'true'::jsonb, 'user_card.is_saved：看的是 viewer 的收藏');
select is(app.user_card(tests.pid('t_bob'), tests.pid('t_alice')) -> 'is_saved', 'false'::jsonb, 'user_card.is_saved：不是對方的收藏');
select is(app.user_card(tests.pid('t_bob'), tests.pid('t_carol')) ->> 'connection_status', 'pending_sent', 'user_card.connection_status');
select is(app.user_card(tests.pid('t_bob'), tests.pid('t_bob')) ->> 'connection_status', 'self', 'user_card：看自己 → self');
select ok(app.user_card(tests.pid('t_alice'), -1) is null, 'user_card：不存在 → null');

-- ============================================================
-- 10. trigger 與 cascade
-- ============================================================
insert into public.posts (author_id, category, subcategory, title, body, updated_at)
  values (tests.pid('t_alice'), 'course', 'x', 'tt', 'b', '2000-01-01 00:00:00');
update public.posts set title = 'tt2' where title = 'tt';
select is((select updated_at from public.posts where title = 'tt2'), app.now_tpe(), 'touch_updated_at：更新時自動寫入 now_tpe');

select tests.create_user('t_gone');
delete from auth.users where email = 't_gone@example.test';
select is((select count(*)::bigint from public.profiles where username = 't_gone'), 0::bigint, '刪除 auth.users → cascade 刪除 profile');

select * from finish();
rollback;
