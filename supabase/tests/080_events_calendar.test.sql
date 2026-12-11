-- T9：events＋calendar（15 支 RPC）。不依賴 seed；fixture 的 username 一律以 t_ 開頭，活動標題以 t_ev_ 開頭。
-- 行為依據：mock/handlers/{events,calendar}.ts、mock/logic/events.ts（host 計入 going；RSVP 檢查順序）。
begin;
select plan(245);

delete from app.dev_flags;

select tests.create_user('t_host');
select tests.create_user('t_bob');
select tests.create_user('t_carol');
select tests.create_user('t_dave');
select tests.create_user('t_erin');
select tests.create_user('t_spam');

-- ---------- 測試用 helper（transaction 內，rollback 後消失） ----------
create function tests.now() returns timestamp
language sql stable security definer set search_path = '' as $$ select app.now_tpe() $$;
create function tests.ts(p_days numeric, p_hours numeric default 0) returns text
language sql stable security definer set search_path = '' as $$
  select to_char(app.now_tpe() + p_days * interval '1 day' + p_hours * interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SS')
$$;
create function tests.eid(p_title text) returns bigint
language sql stable security definer set search_path = '' as $$
  select e.id from public.events e where e.title = p_title
$$;
create function tests.cid(p_name text) returns bigint
language sql stable security definer set search_path = '' as $$
  select c.id from public.communities c where c.name = p_name
$$;
create function tests.evbody(p_title text, p_days numeric, p_extra jsonb default '{}') returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('title', p_title, 'description', 'd', 'event_type', 'study',
    'start_at', tests.ts(p_days), 'end_at', tests.ts(p_days, 2), 'location', 'Room', 'tags', '[]'::jsonb) || p_extra
$$;
create function tests.r() returns jsonb language sql stable set search_path = '' as $$
  select current_setting('t.r')::jsonb
$$;
create function tests.n_events() returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from public.events
$$;
create function tests.n_rows(p_table text, p_where text default 'true') returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare v bigint;
begin execute format('select count(*) from public.%I where %s', p_table, p_where) into v; return v; end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- ---------- 資料：社群與活動 ----------
insert into public.communities (name, category, description, visibility, invite_code, creator_id) values
  ('t_c_pub', 'course', 'x', 'public', 't9pub', tests.pid('t_host')),
  ('t_c_priv', 'course', 'x', 'private', 't9priv', tests.pid('t_host'));
insert into public.community_members (community_id, user_id, role) values
  (tests.cid('t_c_pub'), tests.pid('t_host'), 'owner'),
  (tests.cid('t_c_pub'), tests.pid('t_carol'), 'admin'),
  (tests.cid('t_c_priv'), tests.pid('t_host'), 'owner'),
  (tests.cid('t_c_priv'), tests.pid('t_bob'), 'member');

-- 主辦人沒有 rsvp 列（seed 的 E5 就是這樣）：host 仍計入 going
insert into public.events (community_id, host_id, title, description, event_type, start_at, end_at, location, capacity, rsvp_deadline, status) values
  (null, tests.pid('t_host'), 't_ev_up1', 'Learn Python together', 'study', app.now_tpe() + interval '2 days', app.now_tpe() + interval '2 days 2 hours', 'Room A', 4, null, 'active'),
  (null, tests.pid('t_host'), 't_ev_up2', 'weekend', 'sport', app.now_tpe() + interval '5 days', app.now_tpe() + interval '5 days 2 hours', 'Park', null, null, 'active'),
  (null, tests.pid('t_host'), 't_ev_past', 'old', 'study', app.now_tpe() - interval '3 days', app.now_tpe() - interval '3 days' + interval '2 hours', 'Room', null, null, 'active'),
  (null, tests.pid('t_host'), 't_ev_cancel', 'x', 'study', app.now_tpe() + interval '3 days', app.now_tpe() + interval '3 days 2 hours', 'Room', null, null, 'cancelled'),
  (tests.cid('t_c_priv'), tests.pid('t_host'), 't_ev_priv', 'secret', 'study', app.now_tpe() + interval '4 days', app.now_tpe() + interval '4 days 2 hours', 'Room', null, null, 'active'),
  (tests.cid('t_c_pub'), tests.pid('t_host'), 't_ev_pub', 'open', 'language', app.now_tpe() + interval '6 days', app.now_tpe() + interval '6 days 2 hours', 'Room', null, null, 'active'),
  (null, tests.pid('t_host'), 't_ev_closed', 'x', 'study', app.now_tpe() + interval '1 day', app.now_tpe() + interval '1 day 2 hours', 'Room', null, app.now_tpe() - interval '1 hour', 'active'),
  (null, tests.pid('t_host'), 't_ev_full', 'x', 'study', app.now_tpe() + interval '7 days', app.now_tpe() + interval '7 days 2 hours', 'Room', 2, null, 'active'),
  (null, tests.pid('t_host'), 't_ev_fullclosed', 'x', 'study', app.now_tpe() + interval '8 days', app.now_tpe() + interval '8 days 2 hours', 'Room', 1, app.now_tpe() - interval '1 hour', 'active');
insert into public.event_rsvps (event_id, user_id, status) values
  (tests.eid('t_ev_full'), tests.pid('t_dave'), 'going');
insert into public.tags (name, name_key, category, created_by) values ('t9tag', 't9tag', 'skill', tests.pid('t_host'));
insert into public.event_tags (event_id, tag_id) select tests.eid('t_ev_up1'), id from public.tags where name_key = 't9tag' and category = 'skill';
insert into public.connections (user_a_id, user_b_id, purpose)
  values (least(tests.pid('t_bob'), tests.pid('t_carol')), greatest(tests.pid('t_bob'), tests.pid('t_carol')), 'course');

-- ============================================================
-- 1. 權限與函式屬性
-- ============================================================
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and p.proconfig @> array['search_path=""']
      and p.proname in ('api_list_events','api_get_event','api_create_event','api_update_event','api_cancel_event',
        'api_rsvp_event','api_cancel_rsvp','api_calendar_window','api_create_calendar_entry','api_update_calendar_entry',
        'api_delete_calendar_entry','api_list_exchanges','api_create_exchange','api_delete_exchange','api_get_counters')),
  15, '15 支 RPC 都是 security definer 且 search_path 為空');
select is(has_function_privilege('anon', 'public.api_get_counters()', 'execute'), false, 'anon 不可執行 api_get_counters');
select is(has_function_privilege('authenticated', 'public.api_get_counters()', 'execute'), true, 'authenticated 可執行 api_get_counters');
select is(has_function_privilege('authenticated', 'app.rsvp_check(boolean,boolean,text,text,boolean)', 'execute'), false, 'authenticated 不可直接執行 app.rsvp_check');
select is(has_function_privilege('authenticated', 'app.event_detail(bigint,bigint)', 'execute'), false, 'authenticated 不可直接執行 app.event_detail');
select is(has_function_privilege('anon', 'public.api_calendar_window(timestamp,timestamp)', 'execute'), false, 'anon 不可執行 api_calendar_window');

-- app.rsvp_check：檢查順序 rsvp_closed → event_full → host_must_attend
select is(tests.api_error($$select app.rsvp_check(false, true, null, 'going', true)$$), '409:rsvp_closed', 'rsvp_check：closed 優先於 full 與 host');
select is(tests.api_error($$select app.rsvp_check(true, true, null, 'going', true)$$), '409:event_full', 'rsvp_check：full 優先於 host');
select is(tests.api_error($$select app.rsvp_check(true, true, 'maybe', 'going', false)$$), '409:event_full', 'rsvp_check：maybe→going 在額滿時被擋');
select is(tests.api_error($$select app.rsvp_check(true, true, 'going', 'going', false)$$), 'ok', 'rsvp_check：已是 going 時額滿不擋');
select is(tests.api_error($$select app.rsvp_check(true, true, null, 'maybe', false)$$), 'ok', 'rsvp_check：maybe 不受額滿限制');
select is(tests.api_error($$select app.rsvp_check(true, false, 'going', 'maybe', true)$$), '400:host_must_attend', 'rsvp_check：主辦人改 maybe');
select is(tests.api_error($$select app.rsvp_check(true, false, 'going', null, true)$$), '400:host_must_attend', 'rsvp_check：主辦人取消報名');
select is(tests.api_error($$select app.rsvp_check(true, false, null, 'going', true)$$), 'ok', 'rsvp_check：主辦人 going');

-- ============================================================
-- 2. api_create_event
-- ============================================================
select tests.login_as(tests.pid('t_host'));
select set_config('t.r', public.api_create_event(tests.evbody('z_new', 9, jsonb_build_object('capacity', 3, 'tags',
  jsonb_build_array(jsonb_build_object('name', 'T9Zed', 'category', 'skill'), jsonb_build_object('name', ' t9zed ', 'category', 'skill')))))::text, true);
select is(tests.keys(tests.r()), tests.sorted(array['id','title','event_type','start_at','end_at','location','online_url','cover_url','capacity',
  'going_count','remaining','is_full','rsvp_deadline','rsvp_open','status','host','community','tags','going_preview','my_rsvp',
  'description','attendees_going','attendees_maybe','can_edit']), 'EventDetail 24 個 key');
select is(tests.r() ->> 'going_count', '1', '建立：主辦人計入 going');
select is(tests.r() ->> 'my_rsvp', 'going', '建立：主辦人 my_rsvp = going');
select is(tests.r() ->> 'remaining', '2', '建立：capacity 3 → remaining 2');
select is((tests.r() ->> 'can_edit')::boolean, true, '建立：主辦人 can_edit');
select is(tests.r() ->> 'rsvp_open', 'true', '建立：rsvp_open');
select is(tests.tag_names(tests.r() -> 'tags'), array['T9Zed'], '建立：標籤去空白、不分大小寫去重');
select is(tests.r() #>> '{host,username}', 't_host', '建立：host 為 UserSummary');
select is(tests.r() -> 'community', 'null'::jsonb, '建立：獨立活動 community 為 null');
select is(jsonb_array_length(tests.r() -> 'attendees_going'), 1, '建立：attendees_going 只有主辦人');
select is(tests.n_rows('event_rsvps', format('event_id = %s and status = ''going'' and user_id = %s', (tests.r() ->> 'id')::bigint, tests.pid('t_host'))), 1::bigint, '建立：寫入主辦人 rsvp 列');

select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_c', 3, jsonb_build_object('community_id', tests.cid('t_c_priv'))))), 'ok', '建立：社群成員可建立社群活動');
select tests.login_as(tests.pid('t_carol'));
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('community_id', tests.cid('t_c_priv'))))), '403:not_member', '建立：非成員 403 not_member');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('community_id', 999999999)))), '403:not_member', '建立：社群不存在也是 not_member');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3) || jsonb_build_object('end_at', tests.ts(3)))), '422:invalid_time_range', '建立：end = start');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('location', '  ', 'online_url', ' ')))), '422:location_required', '建立：地點與連結皆空');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('location', '', 'online_url', 'https://x.test')))), 'ok', '建立：只有線上連結可以');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('rsvp_deadline', tests.ts(3, 1))))), '422:invalid_deadline', '建立：截止晚於開始');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('rsvp_deadline', tests.ts(3))))), 'ok', '建立：截止等於開始可以');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('   ', 3))), '422:validation_error', '建立：標題空白');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('event_type', 'party')))), '422:validation_error', '建立：event_type 不合法');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('capacity', 0)))), '422:validation_error', '建立：capacity 0');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('capacity', 501)))), '422:validation_error', '建立：capacity 501');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3) - 'start_at')), '422:validation_error', '建立：缺 start_at');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('start_at', 'not-a-time')))), '422:validation_error', '建立：start_at 格式錯誤');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('tags', jsonb_build_array(jsonb_build_object('name', '', 'category', 'skill')))))), '422:invalid_tag_name', '建立：標籤名稱空');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('tags', jsonb_build_array(jsonb_build_object('name', 'a', 'category', 'trait')))))), '422:invalid_tag_category', '建立：trait 類別不允許');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_x', 3, jsonb_build_object('tags',
  (select jsonb_agg(jsonb_build_object('name', 'n' || g, 'category', 'skill')) from generate_series(1, 11) g))))), '422:too_many_tags', '建立：11 個標籤');
select is(tests.n_rows('events', 'title = ''z_x'''), 2::bigint, '建立：失敗的輸入沒有留下孤兒活動（只有兩個成功案例）');

-- ============================================================
-- 3. api_get_event 與可見性
-- ============================================================
select tests.login_as(tests.pid('t_bob'));
select set_config('t.r', public.api_get_event(tests.eid('t_ev_up1'))::text, true);
select is(tests.r() ->> 'going_count', '1', '主辦人沒有 rsvp 列仍計入 going_count');
select is(tests.r() -> 'going_preview' -> 0 ->> 'username', 't_host', 'going_preview 主辦人排第一');
select is(tests.r() ->> 'my_rsvp', null, '未報名 my_rsvp 為 null');
select is((tests.r() ->> 'can_edit')::boolean, false, '非主辦 can_edit false');
select is(tests.tag_names(tests.r() -> 'tags'), array['t9tag'], '標籤依 tag id 回傳');
select is(tests.api_error(format($$select public.api_get_event(%s)$$, tests.eid('t_ev_priv'))), 'ok', '私密社群活動：成員可看');
select tests.login_as(tests.pid('t_carol'));
select is(tests.api_error(format($$select public.api_get_event(%s)$$, tests.eid('t_ev_priv'))), '404:event_not_found', '私密社群活動：非成員 404');
select is(tests.api_error(format($$select public.api_get_event(%s)$$, tests.eid('t_ev_pub'))), 'ok', '公開社群活動：任何人可看');
select is(tests.api_error($$select public.api_get_event(999999999)$$), '404:event_not_found', '不存在 404');
select tests.login_as(tests.pid('t_host'));
select set_config('t.r', public.api_get_event(tests.eid('t_ev_pub'))::text, true);
select is(tests.r() #>> '{community,name}', 't_c_pub', 'community 為 CommunityRef');
select is(jsonb_typeof(tests.r() -> 'community' -> 'id'), 'number', 'CommunityRef.id 為數字');

-- ============================================================
-- 4. api_list_events
-- ============================================================
select tests.login_as(tests.pid('t_bob'));
select set_config('t.r', public.api_list_events(jsonb_build_object('q', 't_ev_'))::text, true);
select is(tests.keys(tests.r()), array['items','page','page_size','total'], 'Page key 集合');
select is(tests.keys(tests.r() -> 'items' -> 0), tests.sorted(array['id','title','event_type','start_at','end_at','location','online_url','cover_url','capacity',
  'going_count','remaining','is_full','rsvp_deadline','rsvp_open','status','host','community','tags','going_preview','my_rsvp']), 'EventSummary 20 個 key');
select is((select array_agg(i ->> 'title' order by o) from jsonb_array_elements(tests.r() -> 'items') with ordinality t(i, o)),
  array['t_ev_closed','t_ev_up1','t_ev_priv','t_ev_up2','t_ev_pub','t_ev_full','t_ev_fullclosed'],
  '預設 upcoming：start_at 舊→新，不含已過去與已取消；bob 是私密社群成員所以看得到 t_ev_priv');
select is((tests.r() ->> 'total')::int, 7, 'total');
select is((select array_agg(i ->> 'title') from jsonb_array_elements(public.api_list_events(jsonb_build_object('q', 't_ev_', 'scope', 'past')) -> 'items') i), array['t_ev_past'], 'scope=past');
select is((select array_agg(i ->> 'title' order by o) from jsonb_array_elements(public.api_list_events(jsonb_build_object('q', 't_ev_', 'scope', 'all')) -> 'items') with ordinality t(i, o)),
  array['t_ev_fullclosed','t_ev_full','t_ev_pub','t_ev_up2','t_ev_priv','t_ev_up1','t_ev_closed','t_ev_past'], 'scope=all：start_at 新→舊，仍排除 cancelled');
select is(public.api_list_events(jsonb_build_object('q', 't_ev_', 'include_cancelled', true)) ->> 'total', '8', 'include_cancelled');
select is((select array_agg(i ->> 'title') from jsonb_array_elements(public.api_list_events(jsonb_build_object('q', 't_ev_', 'community_id', tests.cid('t_c_pub'))) -> 'items') i), array['t_ev_pub'], 'community_id 篩選');
select is((select array_agg(i ->> 'title') from jsonb_array_elements(public.api_list_events(jsonb_build_object('q', 't_ev_', 'event_type', 'sport')) -> 'items') i), array['t_ev_up2'], 'event_type 篩選');
select is((select array_agg(i ->> 'title') from jsonb_array_elements(public.api_list_events(jsonb_build_object('q', 'LEARN PYTHON')) -> 'items') i), array['t_ev_up1'], 'q 比對說明，不分大小寫');
select is(public.api_list_events(jsonb_build_object('q', 't_ev_%')) ->> 'total', '0', 'q 的 % 不是萬用字元');
select is(public.api_list_events(jsonb_build_object('q', 't_ev_', 'page_size', 2, 'page', 2)) ->> 'page', '2', 'page 回傳');
select is(jsonb_array_length(public.api_list_events(jsonb_build_object('q', 't_ev_', 'page_size', 2, 'page', 2)) -> 'items'), 2, 'page_size 2');
select is((select array_agg(i ->> 'title') from jsonb_array_elements(public.api_list_events(jsonb_build_object('q', 't_ev_', 'page_size', 2, 'page', 2)) -> 'items') i), array['t_ev_priv','t_ev_up2'], '第 2 頁內容');
select tests.login_as(tests.pid('t_carol'));
select is((select array_agg(i ->> 'title') from jsonb_array_elements(public.api_list_events(jsonb_build_object('q', 't_ev_priv')) -> 'items') i), null, '私密社群活動：非成員的列表看不到');
select tests.login_as(tests.pid('t_host'));
select is(public.api_list_events(jsonb_build_object('q', 't_ev_', 'mine', 'hosting')) ->> 'total', '7', 'mine=hosting：我主辦的 upcoming／active 活動');
select is(public.api_list_events(jsonb_build_object('q', 't_ev_', 'mine', 'attending')) ->> 'total', '0', 'mine=attending 不含我主辦的');

-- ============================================================
-- 5. api_rsvp_event／api_cancel_rsvp
-- ============================================================
select tests.login_as(tests.pid('t_bob'));
select set_config('t.r', public.api_rsvp_event(tests.eid('t_ev_up1'), '{"status":"going"}')::text, true);
select is(tests.r() ->> 'going_count', '2', 'RSVP going：計數 +1');
select is(tests.r() ->> 'my_rsvp', 'going', 'RSVP going：my_rsvp');
select is(tests.r() -> 'attendees_going' -> 0 ->> 'username', 't_host', 'attendees_going：主辦人第一');
select is(tests.r() -> 'attendees_going' -> 1 ->> 'username', 't_bob', 'attendees_going：報名者在後');
select is(tests.r() ->> 'remaining', '2', 'RSVP going：remaining');
select is(tests.keys(tests.r()), tests.sorted(array['id','title','event_type','start_at','end_at','location','online_url','cover_url','capacity',
  'going_count','remaining','is_full','rsvp_deadline','rsvp_open','status','host','community','tags','going_preview','my_rsvp',
  'description','attendees_going','attendees_maybe','can_edit']), 'RSVP 回傳 EventDetail');
select set_config('t.r', public.api_rsvp_event(tests.eid('t_ev_up1'), '{"status":"maybe"}')::text, true);
select is(tests.r() ->> 'going_count', '1', 'going→maybe：going_count 回到 1');
select is(tests.r() -> 'attendees_maybe' -> 0 ->> 'username', 't_bob', 'maybe 出現在 attendees_maybe');
select set_config('t.r', public.api_rsvp_event(tests.eid('t_ev_up1'), '{"status":"not_going"}')::text, true);
select is(tests.r() ->> 'my_rsvp', 'not_going', 'not_going 保留列，my_rsvp = not_going');
select is(tests.r() ->> 'going_count', '1', 'not_going 不計入 going');
select is(tests.n_rows('event_rsvps', format('event_id = %s and user_id = %s', tests.eid('t_ev_up1'), tests.pid('t_bob'))), 1::bigint, 'RSVP 只有一列（upsert）');

-- 檢查順序：404 → rsvp_closed → event_full → host_must_attend
select is(tests.api_error($$select public.api_rsvp_event(999999999, '{"status":"foo"}')$$), '422:validation_error', 'status 不合法優先於 404');
select is(tests.api_error($$select public.api_rsvp_event(999999999, '{"status":"going"}')$$), '404:event_not_found', '不存在 404');
select tests.login_as(tests.pid('t_carol'));
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_priv'))), '404:event_not_found', '私密社群活動非成員 404');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_closed'))), '409:rsvp_closed', '截止後 rsvp_closed');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_past'))), '409:rsvp_closed', '已開始／已過去 rsvp_closed');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_cancel'))), '409:rsvp_closed', '已取消 rsvp_closed');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_fullclosed'))), '409:rsvp_closed', '又滿又截止：rsvp_closed 優先');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_full'))), '409:event_full', '額滿 going → event_full');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"maybe"}')$$, tests.eid('t_ev_full'))), 'ok', '額滿 maybe 不受限');
select set_config('t.r', public.api_get_event(tests.eid('t_ev_full'))::text, true);
select is(tests.r() ->> 'going_count', '2', 'maybe 不計入 going_count');
select is((tests.r() ->> 'is_full')::boolean, true, 'is_full');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_full'))), '409:event_full', 'maybe→going 在額滿時被擋');
select tests.login_as(tests.pid('t_dave'));
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_full'))), 'ok', '已是 going 的人再送 going 不被擋');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"not_going"}')$$, tests.eid('t_ev_full'))), 'ok', 'going → not_going 釋出名額');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_full'))), 'ok', '名額釋出後可再 going');
select tests.login_as(tests.pid('t_erin'));
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_full'))), '409:event_full', '名額被補回後再度額滿（循序）');
select tests.login_as(tests.pid('t_host'));
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"maybe"}')$$, tests.eid('t_ev_up1'))), '400:host_must_attend', '主辦人 maybe');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"not_going"}')$$, tests.eid('t_ev_up1'))), '400:host_must_attend', '主辦人 not_going');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"going"}')$$, tests.eid('t_ev_up1'))), 'ok', '主辦人 going');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"maybe"}')$$, tests.eid('t_ev_past'))), '409:rsvp_closed', '主辦人在已結束活動：rsvp_closed 優先於 host_must_attend');
select is(tests.api_error(format($$select public.api_rsvp_event(%s, '{"status":"maybe"}')$$, tests.eid('t_ev_full'))), '400:host_must_attend', '主辦人在額滿活動 maybe：host_must_attend');
select is(tests.n_rows('event_rsvps', format('event_id = %s and user_id = %s and status = ''going''', tests.eid('t_ev_up1'), tests.pid('t_host'))), 1::bigint, '主辦人 going 後只有一列');

select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error(format($$select public.api_cancel_rsvp(%s)$$, tests.eid('t_ev_up1'))), 'ok', 'cancel_rsvp 成功');
select is(public.api_get_event(tests.eid('t_ev_up1')) ->> 'my_rsvp', null, 'cancel_rsvp 後 my_rsvp 為 null');
select is(tests.n_rows('event_rsvps', format('event_id = %s and user_id = %s', tests.eid('t_ev_up1'), tests.pid('t_bob'))), 0::bigint, 'cancel_rsvp 刪除列');
select is(tests.api_error(format($$select public.api_cancel_rsvp(%s)$$, tests.eid('t_ev_closed'))), '409:rsvp_closed', 'cancel_rsvp：已截止');
select is(tests.api_error($$select public.api_cancel_rsvp(999999999)$$), '404:event_not_found', 'cancel_rsvp：不存在');
select tests.login_as(tests.pid('t_carol'));
select is(tests.api_error(format($$select public.api_cancel_rsvp(%s)$$, tests.eid('t_ev_priv'))), '404:event_not_found', 'cancel_rsvp：私密社群非成員');
select tests.login_as(tests.pid('t_host'));
select is(tests.api_error(format($$select public.api_cancel_rsvp(%s)$$, tests.eid('t_ev_up1'))), '400:host_must_attend', 'cancel_rsvp：主辦人');

-- ============================================================
-- 6. api_update_event／api_cancel_event
-- ============================================================
select is(public.api_update_event(tests.eid('t_ev_up2'), '{"title":"t_ev_up2 renamed"}') ->> 'title', 't_ev_up2 renamed', '更新標題');
select is(public.api_get_event(tests.eid('t_ev_up2 renamed')) ->> 'description', 'weekend', '沒帶的欄位不變');
select is(public.api_update_event(tests.eid('t_ev_up2 renamed'), '{"capacity":5,"cover_url":"https://abc.supabase.co/storage/v1/object/public/images/u1/a.png"}') ->> 'remaining', '4', '更新 capacity');
select is(public.api_update_event(tests.eid('t_ev_up2 renamed'), '{"capacity":null,"cover_url":null}') ->> 'capacity', null, 'capacity 可設為 null');
select is(public.api_update_event(tests.eid('t_ev_up2 renamed'), '{"capacity":null}') -> 'cover_url', 'null'::jsonb, 'cover_url 設為 null');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"cover_url":"javascript:alert(1)"}')$$, tests.eid('t_ev_up2 renamed'))), '422:validation_error', 'update_event：cover_url 不接受 javascript: → 422');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"cover_url":"http://x.test/c.png"}')$$, tests.eid('t_ev_up2 renamed'))), '422:validation_error', 'update_event：cover_url 不接受 http: → 422');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_badcover', 3, '{"cover_url":"//evil.test/c.png"}'))), '422:validation_error', 'create_event：cover_url 不接受 protocol-relative → 422');
select is(public.api_update_event(tests.eid('t_ev_up2 renamed'), '{"cover_url":"/demo/events/c.png"}') ->> 'cover_url', '/demo/events/c.png', 'update_event：cover_url 接受 /demo/ 路徑');
select is(public.api_update_event(tests.eid('t_ev_up2 renamed'), '{"cover_url":null}') -> 'cover_url', 'null'::jsonb, 'update_event：cover_url=null 清除');
-- online_url 只收 http(s)（擋儲存型 XSS：javascript:／data:／大小寫變體）
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_badurl1', 3, '{"online_url":"javascript:alert(1)"}'))), '422:validation_error', 'create_event：online_url 不接受 javascript: → 422');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_badurl2', 3, '{"online_url":"JavaScript:alert(1)"}'))), '422:validation_error', 'create_event：online_url 不接受 JavaScript:（大小寫）→ 422');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_badurl3', 3, '{"online_url":"data:text/html,<script>1</script>"}'))), '422:validation_error', 'create_event：online_url 不接受 data: → 422');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_badurl4', 3, '{"online_url":"meet.example.test/x"}'))), '422:validation_error', 'create_event：online_url 沒有 scheme → 422');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_goodurl', 3, '{"online_url":"HTTPS://meet.example.test/x"}'))), 'ok', 'create_event：online_url https（大小寫不拘）可');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"online_url":"javascript:alert(1)"}')$$, tests.eid('t_ev_up2 renamed'))), '422:validation_error', 'update_event：online_url 不接受 javascript: → 422');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"online_url":"JavaScript:alert(1)"}')$$, tests.eid('t_ev_up2 renamed'))), '422:validation_error', 'update_event：online_url 不接受 JavaScript: → 422');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"online_url":"data:text/html;base64,AAAA"}')$$, tests.eid('t_ev_up2 renamed'))), '422:validation_error', 'update_event：online_url 不接受 data: → 422');
select is(public.api_update_event(tests.eid('t_ev_up2 renamed'), '{"online_url":"https://meet.example.test/ok"}') ->> 'online_url', 'https://meet.example.test/ok', 'update_event：online_url https 可');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"title":"  "}')$$, tests.eid('t_ev_up2 renamed'))), '422:validation_error', '更新：標題空白');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"capacity":1}')$$, tests.eid('t_ev_full'))), '409:capacity_below_going', '更新：名額低於 going（host＋dave）');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"capacity":2}')$$, tests.eid('t_ev_full'))), 'ok', '更新：名額等於 going 可以');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"location":"","online_url":""}')$$, tests.eid('t_ev_full'))), '422:location_required', '更新：清空地點與連結');
select is(tests.api_error(format($$select public.api_update_event(%s, jsonb_build_object('rsvp_deadline', %L))$$, tests.eid('t_ev_full'), tests.ts(8))), '422:invalid_deadline', '更新：截止晚於開始');
select is(tests.api_error(format($$select public.api_update_event(%s, jsonb_build_object('start_at', %L))$$, tests.eid('t_ev_full'), tests.ts(9))), '422:invalid_time_range', '更新：開始晚於結束');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"event_type":"party"}')$$, tests.eid('t_ev_full'))), '422:validation_error', '更新：event_type 不合法');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"capacity":0}')$$, tests.eid('t_ev_full'))), '422:validation_error', '更新：capacity 0');
-- 標籤整組取代；不合法時活動不被修改
select is((select array_agg(n order by n) from unnest(tests.tag_names(public.api_update_event(tests.eid('t_ev_up1'), '{"tags":[{"name":"Rust","category":"skill"},{"name":"Go","category":"skill"}]}') -> 'tags')) n),
  array['Go','Rust'], '更新：整組取代標籤（舊的 t9tag 消失）');
select is(tests.api_error(format($$select public.api_update_event(%s, '{"title":"changed","tags":[{"name":"x","category":"trait"}]}')$$, tests.eid('t_ev_up1'))), '422:invalid_tag_category', '更新：標籤不合法');
select is(public.api_get_event(tests.eid('t_ev_up1')) ->> 'title', 't_ev_up1', '更新：標籤不合法時標題不變');
select is(jsonb_array_length(public.api_update_event(tests.eid('t_ev_up1'), '{"tags":[]}') -> 'tags'), 0, '更新：tags=[] 清空標籤');
select is(tests.api_error($$select public.api_update_event(999999999, '{}')$$), '404:event_not_found', '更新：不存在');
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error(format($$select public.api_update_event(%s, '{"title":"hack"}')$$, tests.eid('t_ev_up1'))), '403:cannot_edit_event', '更新：非主辦 403');
select is(tests.api_error(format($$select public.api_cancel_event(%s)$$, tests.eid('t_ev_up1'))), '403:cannot_edit_event', '取消：非主辦 403');
select tests.login_as(tests.pid('t_carol'));
select is(tests.api_error(format($$select public.api_update_event(%s, '{"title":"hack"}')$$, tests.eid('t_ev_priv'))), '404:event_not_found', '更新：不可見先 404');
select is(public.api_update_event(tests.eid('t_ev_pub'), '{"title":"t_ev_pub by admin"}') ->> 'can_edit', 'true', '社群 admin 可編輯社群活動');
select is(public.api_get_event(tests.eid('t_ev_up1')) ->> 'can_edit', 'false', '社群 admin 對獨立活動不可編輯');
-- 取消
select tests.login_as(tests.pid('t_host'));
select is(public.api_cancel_event(tests.eid('t_ev_up1')) ->> 'status', 'cancelled', '取消活動');
select is(tests.api_error(format($$select public.api_cancel_event(%s)$$, tests.eid('t_ev_up1'))), '409:already_cancelled', '重複取消');
select is(tests.api_error(format($$select public.api_cancel_event(%s)$$, tests.eid('t_ev_cancel'))), '409:already_cancelled', '已取消的 fixture');
select is(public.api_list_events(jsonb_build_object('q', 't_ev_up1')) ->> 'total', '0', '取消後不在預設列表');
select is(public.api_list_events(jsonb_build_object('q', 't_ev_up1', 'include_cancelled', true)) ->> 'total', '1', 'include_cancelled 可見');
select is(tests.api_error($$select public.api_cancel_event(999999999)$$), '404:event_not_found', '取消：不存在');

-- ============================================================
-- 7. api_calendar_window
-- ============================================================
-- bob：going t_ev_up2(+5d)、maybe t_ev_pub(+6d)、not_going t_ev_full；entry +5d 1h～+5d 3h；entry +10d
select tests.login_as(tests.pid('t_bob'));
select public.api_rsvp_event(tests.eid('t_ev_up2 renamed'), '{"status":"going"}');
select public.api_rsvp_event(tests.eid('t_ev_pub by admin'), '{"status":"maybe"}');
select public.api_rsvp_event(tests.eid('t_ev_full'), '{"status":"not_going"}');
select public.api_rsvp_event(tests.eid('t_ev_priv'), '{"status":"going"}');
select set_config('t.r', public.api_create_calendar_entry(jsonb_build_object('title', 'c_overlap', 'kind', 'study', 'start_at', tests.ts(5, 1), 'end_at', tests.ts(5, 3), 'location', 'L', 'note', 'N'))::text, true);
select is(tests.keys(tests.r()), tests.sorted(array['source','id','title','start_at','end_at','location','online_url','community','event_type','kind',
  'rsvp_status','is_host','tags','partner','note']), 'CalendarItem 15 個 key');
select is(tests.r() ->> 'source', 'entry', 'entry.source');
select is(tests.r() ->> 'kind', 'study', 'entry.kind');
select is(tests.r() ->> 'online_url', '', 'entry.online_url 為空字串');
select is(tests.r() -> 'event_type', 'null'::jsonb, 'entry.event_type 為 null');
select is(tests.r() -> 'partner', 'null'::jsonb, 'entry.partner 為 null');
select is(tests.r() ->> 'note', 'N', 'entry.note');
select is((tests.r() ->> 'is_host')::boolean, false, 'entry.is_host false');
select public.api_create_calendar_entry(jsonb_build_object('title', 'c_far', 'kind', 'other', 'start_at', tests.ts(10), 'end_at', tests.ts(10, 1)));

select set_config('t.r', public.api_calendar_window(tests.now(), tests.now() + interval '7 days')::text, true);
select is((select array_agg(i ->> 'title' order by o) from jsonb_array_elements(tests.r()) with ordinality t(i, o)),
  array['t_ev_priv', 't_ev_up2 renamed', 'c_overlap', 't_ev_pub by admin'],
  '視窗：going／maybe 活動＋entries，依 start_at 遞增；排除 not_going 與視窗外');
select is(public.api_calendar_window(tests.now(), tests.now() + interval '7 days') -> 2 ->> 'source', 'entry', '同為 entry 的項目 source = entry');
select set_config('t.r', (select i::text from jsonb_array_elements(public.api_calendar_window(tests.now(), tests.now() + interval '7 days')) i where i ->> 'title' = 't_ev_up2 renamed'), true);
select is(tests.keys(tests.r()), tests.sorted(array['source','id','title','start_at','end_at','location','online_url','community','event_type','kind',
  'rsvp_status','is_host','tags','partner','note']), '活動 CalendarItem 同為 15 個 key');
select is(tests.r() ->> 'rsvp_status', 'going', '活動 rsvp_status');
select is(tests.r() ->> 'event_type', 'sport', '活動 event_type');
select is(tests.r() -> 'kind', 'null'::jsonb, '活動 kind 為 null');
select is(tests.r() ->> 'note', '', '活動 note 為空字串');
select is((tests.r() ->> 'is_host')::boolean, false, '活動 is_host（bob 非主辦）');
select is(tests.r() -> 'partner', 'null'::jsonb, '活動 partner 為 null');
select is((select i ->> 'rsvp_status' from jsonb_array_elements(public.api_calendar_window(tests.now(), tests.now() + interval '7 days')) i where i ->> 'title' = 't_ev_pub by admin'), 'maybe', 'maybe 會出現在行事曆');
select is((select i #>> '{community,name}' from jsonb_array_elements(public.api_calendar_window(tests.now(), tests.now() + interval '7 days')) i where i ->> 'title' = 't_ev_pub by admin'), 't_c_pub', '活動 community');
-- 邊界：end = p_start 不算；start = p_end 算（between 含端點）；跨視窗項目算
select is(jsonb_array_length(public.api_calendar_window(tests.now() + interval '5 days 2 hours', tests.now() + interval '5 days 4 hours')), 1,
  '視窗 [活動結束, +2h]：活動排除，跨視窗的 entry 納入');
select is(jsonb_array_length(public.api_calendar_window(tests.now() + interval '4 days 23 hours', tests.now() + interval '5 days')), 1,
  '視窗結尾剛好等於活動開始：納入');
select is(jsonb_array_length(public.api_calendar_window(tests.now() + interval '4 days', tests.now() + interval '4 days 23 hours')), 1,
  '視窗結尾早於活動開始：只剩 t_ev_priv');
-- 主辦人自己的活動；取消的活動不出現
select tests.login_as(tests.pid('t_host'));
select is((select count(*)::int from jsonb_array_elements(public.api_calendar_window(tests.now(), tests.now() + interval '30 days')) i where i ->> 'title' like 't_ev_%'), 6,
  '主辦人：自己主辦的 active 活動（含 host 沒有 rsvp 列者），不含 cancelled');
select is((select i ->> 'is_host' from jsonb_array_elements(public.api_calendar_window(tests.now(), tests.now() + interval '30 days')) i where i ->> 'title' = 't_ev_up2 renamed'), 'true', '主辦人 is_host');
select is((select i ->> 'rsvp_status' from jsonb_array_elements(public.api_calendar_window(tests.now(), tests.now() + interval '30 days')) i where i ->> 'title' = 't_ev_up2 renamed'), 'going', '主辦人沒有 rsvp 列時 rsvp_status = going');
select is((select count(*)::int from jsonb_array_elements(public.api_calendar_window(tests.now() - interval '10 days', tests.now() + interval '30 days')) i where i ->> 'title' in ('t_ev_cancel', 't_ev_up1')), 0, '取消的活動不出現');
-- 看不到的活動不出現（bob 被移出私密社群後）
select tests.logout();
delete from public.community_members where community_id = tests.cid('t_c_priv') and user_id = tests.pid('t_bob');
select tests.login_as(tests.pid('t_bob'));
select is((select count(*)::int from jsonb_array_elements(public.api_calendar_window(tests.now(), tests.now() + interval '7 days')) i where i ->> 'title' = 't_ev_priv'), 0, '不再可見的私密社群活動不出現在行事曆');
-- 別人的 entries 看不到
select tests.login_as(tests.pid('t_carol'));
select is((select count(*)::int from jsonb_array_elements(public.api_calendar_window(tests.now(), tests.now() + interval '30 days')) i where i ->> 'source' = 'entry'), 0, '看不到別人的 entries');
select is(tests.api_error($$select public.api_calendar_window(null, tests.now())$$), '422:validation_error', '視窗：null 參數');

-- ============================================================
-- 8. calendar entries
-- ============================================================
select tests.login_as(tests.pid('t_bob'));
select set_config('t.r', public.api_create_calendar_entry(jsonb_build_object('title', '  with partner  ', 'kind', 'exchange', 'start_at', tests.ts(20), 'end_at', tests.ts(20, 1), 'partner_id', tests.pid('t_carol')))::text, true);
select is(tests.r() ->> 'title', 'with partner', 'entry：標題 strip');
select is(tests.r() #>> '{partner,username}', 't_carol', 'entry：已連結的 partner');
select is(tests.r() ->> 'location', '', 'entry：location 預設空字串');
select is(tests.api_error(format($$select public.api_create_calendar_entry(%L::jsonb)$$, jsonb_build_object('title', 'x', 'kind', 'study', 'start_at', tests.ts(20), 'end_at', tests.ts(20)))), '422:invalid_time_range', 'entry：end = start');
select is(tests.api_error(format($$select public.api_create_calendar_entry(%L::jsonb)$$, jsonb_build_object('title', ' ', 'kind', 'study', 'start_at', tests.ts(20), 'end_at', tests.ts(21)))), '422:validation_error', 'entry：標題空白');
select is(tests.api_error(format($$select public.api_create_calendar_entry(%L::jsonb)$$, jsonb_build_object('title', 'x', 'kind', 'party', 'start_at', tests.ts(20), 'end_at', tests.ts(21)))), '422:validation_error', 'entry：kind 不合法');
select is(tests.api_error(format($$select public.api_create_calendar_entry(%L::jsonb)$$, jsonb_build_object('title', 'x', 'kind', 'study', 'start_at', 'nope', 'end_at', tests.ts(21)))), '422:validation_error', 'entry：時間格式錯誤');
select is(tests.api_error(format($$select public.api_create_calendar_entry(%L::jsonb)$$, jsonb_build_object('title', 'x', 'kind', 'exchange', 'start_at', tests.ts(20), 'end_at', tests.ts(21), 'partner_id', tests.pid('t_dave')))), '403:not_connected', 'entry：partner 未連結');
select is(tests.api_error(format($$select public.api_create_calendar_entry(%L::jsonb)$$, jsonb_build_object('title', 'x', 'kind', 'exchange', 'start_at', tests.ts(20), 'end_at', tests.ts(21), 'partner_id', tests.pid('t_bob')))), '403:not_connected', 'entry：partner 不能是自己');
select is(tests.api_error(format($$select public.api_create_calendar_entry(%L::jsonb)$$, jsonb_build_object('title', 'x', 'kind', 'exchange', 'start_at', tests.ts(20), 'end_at', tests.ts(21), 'partner_id', null))), 'ok', 'entry：partner_id null 可以');
select set_config('t.eid', (tests.r() ->> 'id'), true);
select set_config('t.r', public.api_update_calendar_entry(current_setting('t.eid')::bigint, '{"title":"renamed"}')::text, true);
select is(tests.r() ->> 'title', 'renamed', '更新 entry：標題');
select is(tests.r() #>> '{partner,username}', 't_carol', '更新 entry：沒帶 partner_id 不變');
select is(tests.r() ->> 'kind', 'exchange', '更新 entry：沒帶的欄位不變');
select is(public.api_update_calendar_entry(current_setting('t.eid')::bigint, '{"partner_id":null}') -> 'partner', 'null'::jsonb, '更新 entry：partner_id null 清除');
select is(tests.api_error(format($$select public.api_update_calendar_entry(%s, jsonb_build_object('partner_id', %s))$$, current_setting('t.eid'), tests.pid('t_dave'))), '403:not_connected', '更新 entry：partner 未連結');
select is(tests.api_error(format($$select public.api_update_calendar_entry(%s, jsonb_build_object('end_at', %L))$$, current_setting('t.eid'), tests.ts(19))), '422:invalid_time_range', '更新 entry：end <= start');
select is(tests.api_error(format($$select public.api_update_calendar_entry(%s, '{"title":""}')$$, current_setting('t.eid'))), '422:validation_error', '更新 entry：標題空白');
select tests.login_as(tests.pid('t_carol'));
select is(tests.api_error(format($$select public.api_update_calendar_entry(%s, '{"title":"hack"}')$$, current_setting('t.eid'))), '404:not_found', '更新他人 entry → 404');
select is(tests.api_error(format($$select public.api_delete_calendar_entry(%s)$$, current_setting('t.eid'))), '404:not_found', '刪除他人 entry → 404');
select is(tests.api_error($$select public.api_update_calendar_entry(999999999, '{}')$$), '404:not_found', '更新不存在 → 404');
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error(format($$select public.api_delete_calendar_entry(%s)$$, current_setting('t.eid'))), 'ok', '刪除自己的 entry');
select is(tests.api_error(format($$select public.api_delete_calendar_entry(%s)$$, current_setting('t.eid'))), '404:not_found', '重複刪除 → 404');
select is(tests.n_rows('calendar_entries', format('id = %s', current_setting('t.eid'))), 0::bigint, 'entry 已刪除');

-- ============================================================
-- 9. exchanges
-- ============================================================
select tests.login_as(tests.pid('t_bob'));
select set_config('t.r', public.api_create_exchange(jsonb_build_object('title', ' coffee ', 'happened_at', tests.ts(-1), 'note', 'n', 'partner_id', tests.pid('t_carol')))::text, true);
select is(tests.keys(tests.r()), tests.sorted(array['id','title','happened_at','note','partner','event','recorded_by_me']), 'ExchangeRecord 7 個 key');
select is(tests.r() ->> 'title', 'coffee', '交流：標題 strip');
select is((tests.r() ->> 'recorded_by_me')::boolean, true, '交流：recorded_by_me');
select is(tests.r() #>> '{partner,username}', 't_carol', '交流：partner');
select is(tests.r() -> 'event', 'null'::jsonb, '交流：event 為 null');
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'x', 'happened_at', tests.ts(-1), 'partner_id', tests.pid('t_dave')))), '403:not_connected', '交流：partner 未連結');
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'x', 'happened_at', tests.ts(1)))), '422:future_time', '交流：未來時間');
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', ' ', 'happened_at', tests.ts(-1)))), '422:validation_error', '交流：標題空白');
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'x', 'happened_at', 'nope'))), '422:validation_error', '交流：時間格式錯誤');
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'x', 'happened_at', tests.ts(-1), 'event_id', 999999999))), '404:event_not_found', '交流：event 不存在');
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'x', 'happened_at', tests.ts(-1), 'event_id', tests.eid('t_ev_priv')))), '404:event_not_found', '交流：event 不可見（bob 已被移出私密社群）');
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'x', 'happened_at', tests.ts(-1), 'event_id', tests.eid('t_ev_up2 renamed')))), 'ok', '交流：going 的參加者可關聯活動');
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'x', 'happened_at', tests.ts(-1), 'event_id', tests.eid('t_ev_pub by admin')))), '403:not_participant', '交流：maybe 不算參加者');
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'x', 'happened_at', tests.ts(-1), 'event_id', tests.eid('t_ev_closed')))), '403:not_participant', '交流：沒報名不算參加者');
select tests.login_as(tests.pid('t_host'));
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'hosted', 'happened_at', tests.ts(-2), 'event_id', tests.eid('t_ev_up2 renamed')))), 'ok', '交流：主辦人（沒有 rsvp 列）可關聯活動');
select is((public.api_list_exchanges() -> 0 -> 'event' ->> 'title'), 't_ev_up2 renamed', '交流：event 為 EventRef');
select tests.login_as(tests.pid('t_carol'));
select is((select array_agg(i ->> 'title' order by o) from jsonb_array_elements(public.api_list_exchanges()) with ordinality t(i, o)), array['coffee'], '列表：別人記錄且 partner 是我的也列出');
select is(public.api_list_exchanges() -> 0 ->> 'recorded_by_me', 'false', '列表：recorded_by_me 為 false');
select is(public.api_list_exchanges() -> 0 #>> '{partner,username}', 't_bob', '列表：partner 是記錄者本人');
select tests.login_as(tests.pid('t_bob'));
select is((select array_agg(i ->> 'title' order by o) from jsonb_array_elements(public.api_list_exchanges()) with ordinality t(i, o)), array['x','coffee'], '列表：happened_at 新→舊（同秒以 id 新→舊）');
select set_config('t.eid', (public.api_list_exchanges() -> 1 ->> 'id'), true);
select tests.login_as(tests.pid('t_carol'));
select is(tests.api_error(format($$select public.api_delete_exchange(%s)$$, current_setting('t.eid'))), '404:not_found', '刪除他人記錄（partner 是我）→ 404');
select tests.login_as(tests.pid('t_bob'));
select is(tests.api_error(format($$select public.api_delete_exchange(%s)$$, current_setting('t.eid'))), 'ok', '刪除自己記錄的');
select is(tests.api_error(format($$select public.api_delete_exchange(%s)$$, current_setting('t.eid'))), '404:not_found', '重複刪除 → 404');

-- ============================================================
-- 10. api_get_counters
-- ============================================================
select tests.logout();
insert into public.messages (sender_id, receiver_id, body) values
  (tests.pid('t_erin'), tests.pid('t_dave'), 'hi'), (tests.pid('t_erin'), tests.pid('t_dave'), 'hi2');
insert into public.messages (sender_id, receiver_id, body, read_at) values (tests.pid('t_erin'), tests.pid('t_dave'), 'read', tests.now());
insert into public.invitations (sender_id, receiver_id, purpose) values (tests.pid('t_erin'), tests.pid('t_dave'), 'course');
insert into public.invitations (sender_id, receiver_id, purpose, status) values (tests.pid('t_host'), tests.pid('t_dave'), 'course', 'declined');
insert into public.community_join_requests (community_id, user_id, direction, invited_by) values
  (tests.cid('t_c_priv'), tests.pid('t_dave'), 'invite', tests.pid('t_host'));
insert into public.community_join_requests (community_id, user_id, direction, status, invited_by) values
  (tests.cid('t_c_pub'), tests.pid('t_dave'), 'invite', 'rejected', tests.pid('t_host'));
insert into public.community_join_requests (community_id, user_id, direction) values
  (tests.cid('t_c_pub'), tests.pid('t_erin'), 'request'), (tests.cid('t_c_pub'), tests.pid('t_bob'), 'request');
insert into public.community_join_requests (community_id, user_id, direction, status) values
  (tests.cid('t_c_pub'), tests.pid('t_dave'), 'request', 'approved');
select tests.login_as(tests.pid('t_dave'));
select set_config('t.r', public.api_get_counters()::text, true);
select is(tests.keys(tests.r()), tests.sorted(array['unread_messages','pending_invitations','pending_community_invites','pending_join_requests']), 'Counters 4 個 key');
select is(tests.r() ->> 'unread_messages', '2', 'unread_messages');
select is(tests.r() ->> 'pending_invitations', '1', 'pending_invitations（只算 pending）');
select is(tests.r() ->> 'pending_community_invites', '1', 'pending_community_invites（只算 pending invite）');
select is(tests.r() ->> 'pending_join_requests', '0', '非管理員 pending_join_requests = 0');
select tests.login_as(tests.pid('t_carol'));
select is(public.api_get_counters() ->> 'pending_join_requests', '2', 'admin：自己社群的 pending request（不含 approved）');
select tests.login_as(tests.pid('t_host'));
select is(public.api_get_counters() ->> 'pending_join_requests', '2', 'owner 同樣計算');
select tests.login_as(tests.pid('t_erin'));
select is(public.api_get_counters() ->> 'pending_join_requests', '0', '申請者本人不算');

-- ============================================================
-- 11. 匿名、rate limit
-- ============================================================
select tests.login_anon();
select ok(tests.api_error($$select public.api_get_counters()$$) like '42501:%', 'anon 呼叫 → permission denied');
select ok(tests.api_error($$select public.api_list_events('{}')$$) like '42501:%', 'anon 呼叫 api_list_events → permission denied');
select tests.login_as(tests.pid('t_spam'));
select is((select count(*)::int from generate_series(1, 10) g, lateral (select public.api_create_event(tests.evbody('z_spam' || g, 12))) x), 10, 'create_event 10 次成功');
select is(tests.api_error(format($$select public.api_create_event(%L::jsonb)$$, tests.evbody('z_spam11', 12))), '429:rate_limited', 'create_event 第 11 次 → 429');

-- ============================================================
-- 12. calendar／exchange：rate limit（120/小時）與每人 1000 筆上限
-- ============================================================
select tests.logout();
select tests.create_user('t_calrl');
select tests.create_user('t_calcap');
select tests.create_user('t_exrl');
select tests.create_user('t_excap');
insert into app.rate_events (profile_id, key) select tests.pid('t_calrl'), 'create_calendar_entry' from generate_series(1, 120);
insert into app.rate_events (profile_id, key) select tests.pid('t_exrl'), 'create_exchange' from generate_series(1, 120);
insert into public.calendar_entries (user_id, title, kind, start_at, end_at)
  select tests.pid('t_calcap'), 'cap' || g, 'other', app.now_tpe() + (g || ' hours')::interval, app.now_tpe() + (g || ' hours 30 minutes')::interval
    from generate_series(-500, 499) g;
insert into public.exchange_records (user_id, title, happened_at)
  select tests.pid('t_excap'), 'cap' || g, app.now_tpe() - (g || ' hours')::interval from generate_series(1, 1000) g;

select tests.login_as(tests.pid('t_calrl'));
select is(tests.api_error(format($$select public.api_create_calendar_entry(%L::jsonb)$$, jsonb_build_object('title', 'rl', 'kind', 'other', 'start_at', tests.ts(5), 'end_at', tests.ts(5, 1)))), '429:rate_limited', 'create_calendar_entry：每小時 120 次，第 121 次 → 429');
select tests.login_as(tests.pid('t_calcap'));
select is(tests.api_error(format($$select public.api_create_calendar_entry(%L::jsonb)$$, jsonb_build_object('title', 'cap', 'kind', 'other', 'start_at', tests.ts(5), 'end_at', tests.ts(5, 1)))), '409:too_many_entries', 'create_calendar_entry：已有 1000 筆（含過去）→ 409 too_many_entries');
select tests.login_as(tests.pid('t_exrl'));
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'rl', 'happened_at', tests.ts(-1)))), '429:rate_limited', 'create_exchange：每小時 120 次，第 121 次 → 429');
select tests.login_as(tests.pid('t_excap'));
select is(tests.api_error(format($$select public.api_create_exchange(%L::jsonb)$$, jsonb_build_object('title', 'cap', 'happened_at', tests.ts(-1)))), '409:too_many_exchanges', 'create_exchange：已有 1000 筆 → 409 too_many_exchanges');
select tests.logout();

select * from finish();
rollback;
