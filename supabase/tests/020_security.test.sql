-- T3：安全層稽核（RLS、權限、DEFINER search_path）＋ realtime／storage 授權 ＋ provider 閘門。
-- 稽核段只讀 catalog，所以放在全部 migration 套用之後執行；之後任何 migration 違規都會讓這個檔案失敗。
-- fixture 一律以 t_ 開頭，不依賴 seed。
begin;
select plan(70);

-- db reset 之後 seed.sql 會寫入 dev flag；先清掉，確保測試不受 seed 影響（rollback 後 seed 原封不動）。
delete from app.dev_flags;

-- ============================================================
-- 1. 稽核：資料表（RLS 全開、anon／authenticated 零權限、無 policy）
-- ============================================================
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and not c.relrowsecurity
      and (n.nspname = 'public' or (n.nspname = 'app' and c.relname in ('rate_events', 'dev_flags')))),
  0, 'public 全部資料表與 app.rate_events／dev_flags 都開啟 RLS');

select is(
  (select coalesce(array_agg(n.nspname || '.' || c.relname order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'app') and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
        or has_any_column_privilege('anon', c.oid, 'select,insert,update,references'))),
  '{}'::text[], 'anon 對 public／app 任何關聯都沒有任何權限');

select is(
  (select coalesce(array_agg(n.nspname || '.' || c.relname order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'app') and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (has_table_privilege('authenticated', c.oid, 'select,insert,update,delete,truncate,references,trigger')
        or has_any_column_privilege('authenticated', c.oid, 'select,insert,update,references'))),
  '{}'::text[], 'authenticated 對 public／app 任何關聯都沒有任何權限');

select is(
  (select coalesce(array_agg(n.nspname || '.' || c.relname order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'app') and c.relkind = 'S'
      and (has_sequence_privilege('anon', c.oid, 'usage,select,update')
        or has_sequence_privilege('authenticated', c.oid, 'usage,select,update'))),
  '{}'::text[], 'sequence：anon／authenticated 無權限');

select is(
  (select count(*)::int from pg_policies where schemaname in ('public', 'app')),
  0, 'public／app 沒有任何 RLS policy（RPC 是唯一入口）');

select is(has_schema_privilege('anon', 'app', 'usage'), false, 'anon 對 app schema 無 usage');
select is(has_schema_privilege('authenticated', 'app', 'usage'), true, 'authenticated 對 app schema 有 usage（policy 需要）');

-- ============================================================
-- 2. 稽核：函式（授權白名單、search_path、require_me）
-- ============================================================
-- 非 extension 擁有的 public／app 函式
create temp table t_fn on commit drop as
  select p.oid, n.nspname, p.proname, p.prosecdef, p.proconfig, p.prosrc,
         p.oid::regprocedure::text as sig,
         (n.nspname = 'public' and p.proname like 'api\_%') as is_api,
         (n.nspname = 'app' and p.oid::regprocedure::text in ('app.current_profile_id()', 'app.is_allowed_auth_user()', 'app.is_active_auth_user()', 'app.own_image_count()', 'app.can_manage_own_images()')) as is_policy_helper
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'app')
     and p.prokind in ('f', 'p')
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');

select ok((select count(*) from t_fn where nspname = 'app') > 20, '稽核樣本：app schema 有函式');
select ok((select count(*) from t_fn where is_api) >= 1, '稽核樣本：至少有 api_fetch_me');

select is(
  (select coalesce(array_agg(f.sig order by f.sig), '{}') from t_fn f
    where exists (
      select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
       where p.oid = f.oid and a.grantee = 0 and a.privilege_type = 'EXECUTE')),
  '{}'::text[], '沒有任何 public／app 函式授權給 PUBLIC');

select is(
  (select coalesce(array_agg(f.sig order by f.sig), '{}') from t_fn f
    where has_function_privilege('anon', f.oid, 'execute')),
  '{}'::text[], 'anon 不能執行任何 public／app 函式');

select is(
  (select coalesce(array_agg(f.sig order by f.sig), '{}') from t_fn f
    where has_function_privilege('authenticated', f.oid, 'execute')
      and not f.is_api and not f.is_policy_helper),
  '{}'::text[], 'authenticated 只能執行 public.api_*、無參數的 app.current_profile_id／is_allowed_auth_user／is_active_auth_user／own_image_count／can_manage_own_images');

select is(
  (select coalesce(array_agg(f.sig order by f.sig), '{}') from t_fn f
    where (f.is_api or f.is_policy_helper) and not has_function_privilege('authenticated', f.oid, 'execute')),
  '{}'::text[], '白名單函式 authenticated 都可執行');

select is((select count(*)::int from t_fn where is_policy_helper), 5, 'policy helper 五支（皆無參數）都存在');
select is(
  (select count(*)::int from t_fn where nspname = 'app' and proname in ('is_allowed_auth_user', 'is_active_auth_user')
     and has_function_privilege('authenticated', oid, 'execute') and sig like '%(uuid)'),
  0, '帶 uuid 參數的帳號判斷函式不授權給 authenticated');

select is(
  (select coalesce(array_agg(f.sig order by f.sig), '{}') from t_fn f where f.nspname = 'public' and not f.is_api),
  '{}'::text[], 'public schema 只放 api_* 函式');

select is(
  (select coalesce(array_agg(f.sig order by f.sig), '{}') from t_fn f where f.is_api and not f.prosecdef),
  '{}'::text[], '每支 public.api_* 都是 SECURITY DEFINER');

select is(
  (select coalesce(array_agg(f.sig order by f.sig), '{}') from t_fn f
    where (f.is_api or f.prosecdef) and not coalesce('search_path=""' = any (f.proconfig), false)),
  '{}'::text[], '所有 api_* 與 DEFINER 函式 proconfig 含 search_path=""');

select is(
  (select coalesce(array_agg(f.sig order by f.sig), '{}') from t_fn f
    where f.is_api and coalesce(substring(f.prosrc from 'app\.[a-z_]+\('), '') not in ('app.require_me(', 'app.require_admin(')),
  '{}'::text[], '每支 public.api_* 的第一個 app.* 呼叫都是 app.require_me() 或（管理員函式）app.require_admin()');

select is(
  (select count(*)::int from pg_trigger t
    where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal
      and t.tgfoid in ('app.guard_auth_user'::regproc, 'app.handle_new_user'::regproc)),
  2, 'auth.users 上有 guard 與 handle_new_user 兩個 trigger');

-- ============================================================
-- 3. fixture
-- ============================================================
select set_config('t3.a', tests.create_user('t_alice')::text, true);
select set_config('t3.b', tests.create_user('t_bob')::text, true);
select set_config('t3.gmail', tests.create_user('t_gmail', '{"email":"someone.t3@gmail.com"}')::text, true);
select set_config('t3.unconf', tests.create_user('t_unconf', '{"confirmed":false}')::text, true);
select set_config('t3.inactive', tests.create_user('t_inactive', '{"is_active":false}')::text, true);

-- 非 Google 帳號：只有 dev flag 開著時才建得起來，建好後把 flag 刪掉（模擬 flag 被關）
select is(
  tests.api_error($$select tests.create_user('t_mail_x', '{"provider":"email"}')$$),
  'P0001:provider_not_allowed', '沒有 dev flag：guard trigger 擋下非 Google 帳號');
insert into app.dev_flags (key, enabled) values ('allow_password_login', true);
select set_config('t3.mail', tests.create_user('t_mail', '{"provider":"email"}')::text, true);
delete from app.dev_flags;

-- 直接寫入 realtime／storage 的 fixture（postgres 身分）
select realtime.send('{"k":"a"}'::jsonb, 'dm.new', 'user:' || current_setting('t3.a'), true);
select realtime.send('{"k":"b"}'::jsonb, 'dm.new', 'user:' || current_setting('t3.b'), true);
select realtime.send('{"k":"m"}'::jsonb, 'dm.new', 'user:' || current_setting('t3.mail'), true);
select realtime.send('{"k":"u"}'::jsonb, 'dm.new', 'user:' || current_setting('t3.unconf'), true);
select realtime.send('{"k":"i"}'::jsonb, 'dm.new', 'user:' || current_setting('t3.inactive'), true);

insert into storage.buckets (id, name, public) values ('t3_other', 't3_other', true) on conflict do nothing;
select set_config('t3.a_uid', (select auth_user_id::text from public.profiles where id = current_setting('t3.a')::bigint), true);
select set_config('t3.b_uid', (select auth_user_id::text from public.profiles where id = current_setting('t3.b')::bigint), true);
insert into storage.objects (bucket_id, name) values ('images', current_setting('t3.b_uid') || '/b-existing.png');

-- ============================================================
-- 4. provider 閘門（require_me）
-- ============================================================
select tests.login_as(current_setting('t3.gmail')::bigint);
select is(tests.keys(public.api_fetch_me()),
  tests.sorted(array['id','username','email','nickname','avatar_url','school','department','grade','bio',
                     'collab_modes','time_slots','profile_completed','created_at','is_admin']),
  'gmail 帳號（任何網域）可取得 Me（14 個欄位）');
select is((public.api_fetch_me() ->> 'email'), 'someone.t3@gmail.com', 'Me.email 來自 auth.users');

select tests.login_as(current_setting('t3.mail')::bigint);
select is(tests.api_error($$select public.api_fetch_me()$$), '403:provider_not_allowed', '非 Google 帳號（flag 已關）api_fetch_me → 403 provider_not_allowed');

select tests.login_as(current_setting('t3.unconf')::bigint);
select is(tests.api_error($$select public.api_fetch_me()$$), '403:provider_not_allowed', 'email 未驗證 → 403 provider_not_allowed');

select tests.login_anon();
select is(tests.api_error($$select public.api_fetch_me()$$), '42501:permission denied for function api_fetch_me', 'anon 不能呼叫 api_fetch_me');

select tests.logout();

-- ============================================================
-- 5. realtime.messages policy
-- ============================================================
select is(
  (select count(*)::int from pg_policies where schemaname = 'realtime' and tablename = 'messages'
     and cmd = 'SELECT' and roles = '{authenticated}'),
  1, 'realtime.messages：有一條只給 authenticated 的 select policy');
select is(
  (select count(*)::int from pg_policies where schemaname = 'realtime' and tablename = 'messages'
     and cmd in ('INSERT', 'ALL', 'UPDATE', 'DELETE')),
  0, 'realtime.messages：沒有 insert／update／delete policy（client 不能自行廣播）');

select tests.login_as(current_setting('t3.a')::bigint);
select set_config('realtime.topic', 'user:' || current_setting('t3.a'), true);
select ok((select count(*) from realtime.messages where extension = 'broadcast') >= 1, 'A 可訂閱 user:A');
select set_config('realtime.topic', 'user:' || current_setting('t3.b'), true);
select is((select count(*)::int from realtime.messages), 0, 'A 不能訂閱 user:B');
select set_config('realtime.topic', 'user:999999999', true);
select is((select count(*)::int from realtime.messages), 0, 'A 不能訂閱不存在的 user 頻道');
select set_config('realtime.topic', 'room:lobby', true);
select is((select count(*)::int from realtime.messages), 0, 'A 不能訂閱其他命名的頻道');
select set_config('realtime.topic', 'user:' || current_setting('t3.a'), true);
select tests.like_ok(tests.api_error(format(
  $$insert into realtime.messages (topic, extension, event, payload, private) values ('user:%s', 'broadcast', 'dm.new', '{}', true)$$,
  current_setting('t3.a'))), '42501:%', 'A 不能自行寫入 realtime.messages（無 insert policy）');

select tests.login_as(current_setting('t3.mail')::bigint);
select set_config('realtime.topic', 'user:' || current_setting('t3.mail'), true);
select is((select count(*)::int from realtime.messages), 0, '非 Google 帳號即使 topic 對也不能訂閱');

select tests.login_as(current_setting('t3.unconf')::bigint);
select set_config('realtime.topic', 'user:' || current_setting('t3.unconf'), true);
select is((select count(*)::int from realtime.messages), 0, 'email 未驗證的帳號不能訂閱');

select tests.login_as(current_setting('t3.inactive')::bigint);
select set_config('realtime.topic', 'user:' || current_setting('t3.inactive'), true);
select is((select count(*)::int from realtime.messages), 0, '停用（is_active=false）的帳號不能訂閱');

select tests.login_anon();
select set_config('realtime.topic', 'user:' || current_setting('t3.a'), true);
select is(
  tests.api_error($$do $x$ begin if exists (select 1 from realtime.messages) then raise exception 'leak'; end if; end $x$$) <> 'P0001:leak',
  true, 'anon 讀不到任何 realtime 訊息');
select tests.logout();

-- ============================================================
-- 6. storage：bucket 與 policy
-- ============================================================
select is((select public from storage.buckets where id = 'images'), true, 'images bucket 存在且為 public');
select is((select file_size_limit from storage.buckets where id = 'images'), 2097152::bigint, 'images 單檔上限 2MB');
select is(
  (select tests.sorted(allowed_mime_types) from storage.buckets where id = 'images'),
  tests.sorted(array['image/jpeg', 'image/png', 'image/webp']), 'images 只允許 jpeg／png／webp');

select is(
  (select tests.sorted(array_agg(cmd || ':' || roles::text)) from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname like 'images\_%'),
  tests.sorted(array['SELECT:{authenticated}', 'INSERT:{authenticated}', 'UPDATE:{authenticated}', 'DELETE:{authenticated}']),
  'storage.objects：images 的 select／insert／update／delete 四條 policy，都只給 authenticated');
select is(
  (select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd = 'ALL'
      and 'anon' = any (roles)),
  0, 'storage.objects：沒有給 anon 的 ALL policy');

-- A 的操作
select tests.login_as(current_setting('t3.a')::bigint);
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/11111111-aaaa-4bbb-8ccc-111111111111.png'), 'A 可寫入自己的 uid 資料夾');
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.b_uid') || '/x.png')), '42501:%', 'A 不能寫入 B 的 uid 資料夾');
-- 檔名必須是 <uid>/<uuid>.(jpg|jpeg|png|webp)（與 uploads.ts 產生的路徑一致）
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/33333333-aaaa-4bbb-8ccc-333333333333.jpg'), 'A 可寫入 <uid>/<uuid>.jpg');
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/44444444-aaaa-4bbb-8ccc-444444444444.jpeg'), 'A 可寫入 <uid>/<uuid>.jpeg');
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/55555555-aaaa-4bbb-8ccc-555555555555.webp'), 'A 可寫入 <uid>/<uuid>.webp');
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/../x.png')), '42501:%', '路徑含 ../ 不放行');
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/sub/11111111-aaaa-4bbb-8ccc-111111111111.png')), '42501:%', '巢狀路徑不放行');
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/11111111-aaaa-4bbb-8ccc-111111111111.gif')), '42501:%', '副檔名 .gif 不放行');
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/11111111-aaaa-4bbb-8ccc-111111111111.png.html')), '42501:%', '雙重副檔名不放行');
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/own.png')), '42501:%', '檔名不是 uuid 不放行');
select tests.like_ok(tests.api_error(format($$update storage.objects set name = %L where name = %L$$,
  current_setting('t3.a_uid') || '/11111111-aaaa-4bbb-8ccc-111111111111.svg', current_setting('t3.a_uid') || '/11111111-aaaa-4bbb-8ccc-111111111111.png')), '42501:%', '把自己的物件改成非法檔名不放行');

select tests.like_ok(tests.api_error($$insert into storage.objects (bucket_id, name) values ('images', 'x.png')$$),
  '42501:%', 'A 不能寫在 bucket 根目錄');
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  upper(current_setting('t3.a_uid')) || '/x.png')), '42501:%', 'uid 大小寫不符不放行');
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('t3_other', %L)$$,
  current_setting('t3.a_uid') || '/x.png')), '42501:%', 'A 不能寫入其他 bucket');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'images'),
  4, 'A 只看得到自己資料夾的物件');
-- 以 DO block 回報受影響列數（api_error 的子交易會還原副作用）
select is(tests.api_error(format($q$do $x$ declare n int; begin
  update storage.objects set name = %L where name = %L;
  get diagnostics n = row_count; raise exception 'rows=%%', n; end $x$$q$,
  current_setting('t3.a_uid') || '/b-stolen.png', current_setting('t3.b_uid') || '/b-existing.png')),
  'P0001:rows=0', 'A 不能 update B 的物件');
select is(tests.api_error(format($q$do $x$ declare n int; begin
  perform set_config('storage.allow_delete_query', 'true', true);  -- 真實 storage 有 protect_delete trigger；Storage API 會設這個旗標，這裡只測 RLS
  delete from storage.objects where name = %L;
  get diagnostics n = row_count; raise exception 'rows=%%', n; end $x$$q$,
  current_setting('t3.b_uid') || '/b-existing.png')),
  'P0001:rows=0', 'A 不能 delete B 的物件');
select tests.like_ok(tests.api_error(format($$update storage.objects set name = %L where name = %L$$,
  current_setting('t3.b_uid') || '/hijack.png', current_setting('t3.a_uid') || '/11111111-aaaa-4bbb-8ccc-111111111111.png')),
  '42501:%', 'A 不能把自己的物件改名搬進 B 的資料夾');
select is(tests.api_error(format($q$do $x$ declare n int; begin
  update storage.objects set name = %L where name = %L;
  get diagnostics n = row_count; raise exception 'rows=%%', n; end $x$$q$,
  current_setting('t3.a_uid') || '/22222222-aaaa-4bbb-8ccc-222222222222.png', current_setting('t3.a_uid') || '/11111111-aaaa-4bbb-8ccc-111111111111.png')),
  'P0001:rows=1', 'A 可以改自己的物件');
select is(tests.api_error(format($q$do $x$ declare n int; begin
  perform set_config('storage.allow_delete_query', 'true', true);  -- 真實 storage 有 protect_delete trigger；Storage API 會設這個旗標，這裡只測 RLS
  delete from storage.objects where name = %L;
  get diagnostics n = row_count; raise exception 'rows=%%', n; end $x$$q$,
  current_setting('t3.a_uid') || '/11111111-aaaa-4bbb-8ccc-111111111111.png')),
  'P0001:rows=1', 'A 可以刪自己的物件');

-- 非 Google 帳號：即使寫在自己的資料夾也被擋
select tests.login_as(current_setting('t3.mail')::bigint);
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  (select auth.uid()::text) || '/11111111-aaaa-4bbb-8ccc-111111111111.png')), '42501:%', '非 Google 帳號不能上傳');

select tests.login_as(current_setting('t3.inactive')::bigint);
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  (select auth.uid()::text) || '/11111111-aaaa-4bbb-8ccc-111111111111.png')), '42501:%', '停用帳號不能上傳');

-- anon
select tests.login_anon();
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/x.png')), '42501:%', 'anon 不能上傳');
select is((select count(*)::int from storage.objects), 0, 'anon 不能列出任何物件');

-- 每人上傳數量上限：自己資料夾內 ≥ 200 個物件就不能再新增（防止塞滿 Storage）
select tests.logout();
insert into storage.objects (bucket_id, name)
  select 'images', current_setting('t3.b_uid') || '/' || gen_random_uuid()::text || '.png'
    from generate_series(1, 200 - (select count(*)::int from storage.objects where bucket_id = 'images' and (storage.foldername(name))[1] = current_setting('t3.b_uid')));
select is((select count(*)::int from storage.objects where bucket_id = 'images' and (storage.foldername(name))[1] = current_setting('t3.b_uid')), 200, '配額 fixture：B 資料夾剛好 200 個物件');
select tests.login_as(current_setting('t3.b')::bigint);
select tests.like_ok(tests.api_error(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.b_uid') || '/aaaaaaaa-aaaa-4bbb-8ccc-aaaaaaaaaaaa.png')), '42501:%', '已達 200 個物件的使用者不能再上傳');
select tests.login_as(current_setting('t3.a')::bigint);
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.a_uid') || '/bbbbbbbb-aaaa-4bbb-8ccc-bbbbbbbbbbbb.png'), '配額是每人各自計算：A 仍可上傳');
select tests.logout();
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where name = current_setting('t3.b_uid') || '/b-existing.png';
select set_config('storage.allow_delete_query', 'false', true);
select tests.login_as(current_setting('t3.b')::bigint);
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('images', %L)$$,
  current_setting('t3.b_uid') || '/aaaaaaaa-aaaa-4bbb-8ccc-aaaaaaaaaaaa.png'), '刪掉一個後（199 個）又可以上傳');
select tests.logout();

select tests.logout();

select * from finish();
rollback;
