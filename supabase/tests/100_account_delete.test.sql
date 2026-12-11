-- 自行刪除帳號：api_delete_account
begin;
select plan(25);

delete from app.dev_flags;
delete from public.communities;

select tests.create_user('t_del');
select tests.create_user('t_adm');
select tests.create_user('t_mem');
select tests.create_user('t_late');
select tests.create_user('t_solo');
select tests.create_user('t_rl');
select tests.create_user('t_inact');
select tests.create_user('t_act');
select set_config('t.inact_uid', (select auth_user_id::text from public.profiles where username = 't_inact'), true);
select set_config('t.del_uid', (select auth_user_id::text from public.profiles where username = 't_del'), true);

-- 社群 A：t_del 建立，成員有 t_late（較晚加入的 member）、t_mem（較早的 member）、t_adm（最晚的 admin）
insert into public.communities (name, category, description, invite_code, creator_id)
values ('dA', 'course', 'x', 'dA_code', tests.pid('t_del'));
update public.communities set avatar_url = 'http://127.0.0.1:54321/storage/v1/object/public/images/' || current_setting('t.del_uid') || '/avA.png' where name = 'dA';
insert into public.community_members (community_id, user_id, role, joined_at)
select c.id, tests.pid(u), r, ts::timestamp from public.communities c,
  (values ('t_del', 'owner', '2026-01-01'), ('t_mem', 'member', '2026-01-02'), ('t_late', 'member', '2026-01-03'), ('t_adm', 'admin', '2026-01-04')) v(u, r, ts)
where c.name = 'dA';
-- 社群 B：t_del 建立，只有普通成員（t_mem 較早、t_late 較晚）
insert into public.communities (name, category, description, invite_code, creator_id)
values ('dB', 'course', 'x', 'dB_code', tests.pid('t_del'));
update public.communities set avatar_url = 'http://127.0.0.1:54321/storage/v1/object/public/images/00000000-0000-0000-0000-000000000000/other.png' where name = 'dB';
insert into public.community_members (community_id, user_id, role, joined_at)
select c.id, tests.pid(u), r, ts::timestamp from public.communities c,
  (values ('t_del', 'owner', '2026-01-01'), ('t_late', 'member', '2026-01-03'), ('t_mem', 'member', '2026-01-02')) v(u, r, ts)
where c.name = 'dB';
-- 社群 C：只有 t_del 一人
insert into public.communities (name, category, description, invite_code, creator_id)
values ('dC', 'course', 'x', 'dC_code', tests.pid('t_del'));
update public.communities set avatar_url = 'http://127.0.0.1:54321/storage/v1/object/public/images/' || current_setting('t.del_uid') || '/avC.png' where name = 'dC';
insert into public.community_members (community_id, user_id, role) select c.id, tests.pid('t_del'), 'owner' from public.communities c where c.name = 'dC';
-- 社群 D：別人建立，t_del 只是成員
insert into public.communities (name, category, description, invite_code, creator_id)
values ('dD', 'course', 'x', 'dD_code', tests.pid('t_mem'));
insert into public.community_members (community_id, user_id, role)
select c.id, tests.pid(u), r from public.communities c, (values ('t_mem', 'owner'), ('t_del', 'member')) v(u, r) where c.name = 'dD';

-- 社群 E：t_del 建立；最早加入的 admin t_inact 已停用，應跳過，轉給 t_act
insert into public.communities (name, category, description, invite_code, creator_id)
values ('dE', 'course', 'x', 'dE_code', tests.pid('t_del'));
insert into public.community_members (community_id, user_id, role, joined_at)
select c.id, tests.pid(u), r, ts::timestamp from public.communities c,
  (values ('t_del', 'owner', '2026-01-01'), ('t_inact', 'admin', '2026-01-02'), ('t_act', 'member', '2026-01-03')) v(u, r, ts)
where c.name = 'dE';
update public.profiles set is_active = false where username = 't_inact';

-- 活動：A 內由 t_del 主辦（應轉移）、獨立活動（應刪除）
insert into public.events (community_id, host_id, title, event_type, start_at, end_at)
select c.id, tests.pid('t_del'), 'evA', 'study', now() + interval '1 day', now() + interval '2 day' from public.communities c where c.name = 'dA';
insert into public.events (community_id, host_id, title, event_type, start_at, end_at)
values (null, tests.pid('t_del'), 'evSolo', 'study', now() + interval '1 day', now() + interval '2 day');
insert into public.community_goals (community_id, title, created_by)
select c.id, 'goalA', tests.pid('t_del') from public.communities c where c.name = 'dA';
update public.events set cover_url = 'http://127.0.0.1:54321/storage/v1/object/public/images/' || current_setting('t.del_uid') || '/covA.png' where title = 'evA';
update public.events set cover_url = 'http://127.0.0.1:54321/storage/v1/object/public/images/' || current_setting('t.del_uid') || '/covSolo.png' where title = 'evSolo';
-- D（別人的社群）內由 t_del 主辦的活動與建立的目標：轉給 D 的擁有者 t_mem，封面仍被引用
insert into public.events (community_id, host_id, title, event_type, start_at, end_at, cover_url)
select c.id, tests.pid('t_del'), 'evD', 'study', now() + interval '1 day', now() + interval '2 day',
  'http://127.0.0.1:54321/storage/v1/object/public/images/' || current_setting('t.del_uid') || '/covD.png'
from public.communities c where c.name = 'dD';
insert into public.community_goals (community_id, title, created_by)
select c.id, 'goalD', tests.pid('t_del') from public.communities c where c.name = 'dD';
-- rate limit：t_rl 已在視窗內用掉 3 次
insert into app.rate_events (profile_id, key) select tests.pid('t_rl'), 'delete_account' from generate_series(1, 3);

-- 1. 確認字串錯誤
select tests.login_as(tests.pid('t_del'));
select is(tests.api_error($$select public.api_delete_account('wrong')$$), '422:confirm_mismatch', '確認字串錯誤 → 422');
select is(tests.api_error($$select public.api_delete_account('')$$), '422:confirm_mismatch', '空字串 → 422');
select is(tests.api_error($$select public.api_delete_account(null)$$), '422:confirm_mismatch', 'null → 422');
select is(tests.api_error($$select public.api_delete_account('T_DEL')$$), '422:confirm_mismatch', '大小寫不同 → 422');
select tests.logout();
select is((select count(*)::int from auth.users where id = (select auth_user_id from public.profiles where username = 't_del')), 1, '錯誤時帳號仍在');

-- 2. 匿名不可呼叫
select tests.login_anon();
select is(tests.api_error($$select public.api_delete_account('t_del')$$), '42501:permission denied for function api_delete_account', '匿名無 execute 權限');
select tests.logout();

-- 3. 正確刪除
select tests.login_as(tests.pid('t_del'));
select is(
  public.api_delete_account('t_del'),
  jsonb_build_object('keep_paths', jsonb_build_array(
    current_setting('t.del_uid') || '/avA.png', current_setting('t.del_uid') || '/covA.png', current_setting('t.del_uid') || '/covD.png')),
  '正確確認字串可刪除；keep_paths 只含轉交後仍被引用且在本人資料夾的路徑');
select tests.logout();
select is((select count(*)::int from public.profiles where username = 't_del'), 0, 'profile 已刪除');
select is((select count(*)::int from auth.users where email = 't_del@example.test'), 0, 'auth.users 已刪除');

-- 4. 社群擁有權轉移
select is((select m.role || ':' || p.username from public.community_members m join public.profiles p on p.id = m.user_id join public.communities c on c.id = m.community_id where c.name = 'dA' and m.role = 'owner'), 'owner:t_adm', 'A：有 admin → 轉給 admin（即使較晚加入）');
select is((select p.username from public.communities c join public.profiles p on p.id = c.creator_id where c.name = 'dA'), 't_adm', 'A：creator_id 同步更新');
select is((select p.username from public.community_members m join public.profiles p on p.id = m.user_id join public.communities c on c.id = m.community_id where c.name = 'dB' and m.role = 'owner'), 't_mem', 'B：無 admin → 最早加入的成員');
select is((select count(*)::int from public.community_members m join public.communities c on c.id = m.community_id where c.name = 'dB'), 2, 'B：成員剩 2 人（舊 owner 已移除）');
select is((select count(*)::int from public.communities where name = 'dC'), 0, 'C：沒有其他成員 → 隨帳號刪除');
select is((select count(*)::int from public.communities where name = 'dD'), 1, 'D：別人的社群不受影響');
select is((select p.username from public.events e join public.profiles p on p.id = e.host_id where e.title = 'evA'), 't_adm', 'A 內活動主辦轉給新擁有者');
select is((select count(*)::int from public.events where title = 'evSolo'), 0, '獨立活動隨帳號刪除');
select is((select p.username from public.community_goals g join public.profiles p on p.id = g.created_by where g.title = 'goalA'), 't_adm', 'A 內目標轉給新擁有者');

select is((select p.username from public.community_members m join public.profiles p on p.id = m.user_id join public.communities c on c.id = m.community_id where c.name = 'dE' and m.role = 'owner'), 't_act', 'E：跳過已停用的 admin，轉給啟用中的成員');
select is((select p.username from public.events e join public.profiles p on p.id = e.host_id where e.title = 'evD'), 't_mem', 'D（他人社群）內主辦的活動轉給該社群擁有者');
select is((select p.username from public.community_goals g join public.profiles p on p.id = g.created_by where g.title = 'goalD'), 't_mem', 'D（他人社群）內建立的目標轉給該社群擁有者');

-- 5. storage 列出／刪除：停用者不可（保留檢舉證據）；已刪帳號（無 profile）可用未過期 JWT 清自己的圖片；他人資料夾不可
insert into storage.objects (bucket_id, name)
  select 'images', current_setting('t.inact_uid') || '/mine.png';
insert into storage.objects (bucket_id, name)
  select 'images', current_setting('t.del_uid') || '/left.png';
select tests.login_as(tests.pid('t_inact'));
select is(tests.api_error(format($q$do $x$ declare n int; begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where name = %L;
  get diagnostics n = row_count; raise exception 'rows=%%', n; end $x$$q$,
  current_setting('t.inact_uid') || '/mine.png')),
  'P0001:rows=0', '被停用的帳號不能刪自己資料夾的物件（保留證據）');
select tests.logout();

-- 模擬已刪帳號：auth.users 與 profile 都不在了，只剩 JWT 的 sub
select set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('t.del_uid'), 'role', 'authenticated', 'aud', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', current_setting('t.del_uid'), true);
select set_config('role', 'authenticated', true);
select is(tests.api_error(format($q$do $x$ declare n int; begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where name = %L;
  get diagnostics n = row_count; raise exception 'rows=%%', n; end $x$$q$,
  current_setting('t.del_uid') || '/left.png')),
  'P0001:rows=1', '已刪帳號仍可用未過期 JWT 刪自己資料夾的物件');
select is(tests.api_error(format($q$do $x$ declare n int; begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where name = %L;
  get diagnostics n = row_count; raise exception 'rows=%%', n; end $x$$q$,
  current_setting('t.inact_uid') || '/mine.png')),
  'P0001:rows=0', '不能刪他人資料夾的物件');
select tests.logout();

-- 6. rate limit：視窗內已有 3 次 → 429
select tests.login_as(tests.pid('t_rl'));
select is(tests.api_error($$select public.api_delete_account('t_rl')$$), '429:rate_limited', '1 小時內第 4 次 → 429');
select tests.logout();

select * from finish();
rollback;
