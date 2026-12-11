-- T7：communities（19 支 RPC＋app.community_summary）
-- 不依賴 seed；fixture 的 username 一律以 t_ 開頭。行為對照 mock/handlers/communities.ts 與 spec §7.9。
begin;
select plan(280);

-- db reset 之後 seed.sql 會寫入 dev flag；清掉，確保測試不受 seed 影響（rollback 後 seed 原封不動）。
delete from app.dev_flags;
-- seed 的社群會干擾列表與推薦的斷言；rollback 後 seed 原封不動。
delete from public.communities;

-- ------------------------------------------------------------
-- 測試用 helper（交易內建立，rollback 後消失）。DEFINER：authenticated 不能直接查表。
-- ------------------------------------------------------------
create function tests.t7_cid(p text) returns bigint
language sql stable security definer set search_path = '' as $$
  select c.id from public.communities c where c.name = p
$$;
create function tests.t7_code(p text) returns text
language sql stable security definer set search_path = '' as $$
  select c.invite_code from public.communities c where c.name = p
$$;
create function tests.t7_n(p text) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.community_members m join public.communities c on c.id = m.community_id where c.name = p
$$;
-- 某社群、某使用者、某方向「最新一筆」申請的 id／status
create function tests.t7_req(p_c text, p_u text, p_dir text) returns bigint
language sql stable security definer set search_path = '' as $$
  select r.id from public.community_join_requests r
  join public.communities c on c.id = r.community_id
  join public.profiles p on p.id = r.user_id
  where c.name = p_c and p.username = p_u and r.direction = p_dir
  order by r.id desc limit 1
$$;
create function tests.t7_rst(p_c text, p_u text, p_dir text) returns text
language sql stable security definer set search_path = '' as $$
  select r.status from public.community_join_requests r where r.id = tests.t7_req(p_c, p_u, p_dir)
$$;
-- 頁面（object.items）或陣列的 name：排序後／原順序
create function tests.t7_names(p jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(e ->> 'name' order by e ->> 'name' collate "C"), '{}'::text[])
  from jsonb_array_elements(case when jsonb_typeof(p) = 'object' then p -> 'items' else p end) e
$$;
create function tests.t7_names_ord(p jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(e ->> 'name' order by o), '{}'::text[])
  from jsonb_array_elements(case when jsonb_typeof(p) = 'object' then p -> 'items' else p end) with ordinality t(e, o)
$$;
-- Member[] 或 JoinRequest[] 的 user.username、Member[] 的 role、user.id（原順序）
create function tests.t7_unames(p jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(e -> 'user' ->> 'username' order by o), '{}'::text[]) from jsonb_array_elements(p) with ordinality t(e, o)
$$;
create function tests.t7_roles(p jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(e ->> 'role' order by o), '{}'::text[]) from jsonb_array_elements(p) with ordinality t(e, o)
$$;
create function tests.t7_uids(p jsonb) returns bigint[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg((e ->> 'id')::bigint order by o), '{}'::bigint[]) from jsonb_array_elements(p) with ordinality t(e, o)
$$;

-- 全域 default privileges 已收回 PUBLIC 的 execute（見 core_schema），helper 要明確授權。
grant execute on all functions in schema tests to anon, authenticated;

select tests.create_user('t_own');
select tests.create_user('t_adm');
select tests.create_user('t_mem');
select tests.create_user('t_out');
select tests.create_user('t_u1');
select tests.create_user('t_u2');
select tests.create_user('t_u3');
select tests.create_user('t_u4');
select tests.create_user('t_u5');
select tests.create_user('t_inv');
select tests.create_user('t_off', '{"is_active":false}');
select tests.create_user('t_rec');
select tests.create_user('t_rl');

-- ============================================================
-- 1. 建立社群（owner）與 DTO
-- ============================================================
select tests.login_as(tests.pid('t_own'));

select ok(public.api_create_community('{"name":"c_pub","category":"course","description":"公開社群","goal_text":"目標","max_members":5,"visibility":"public","tags":[{"name":"T7Calc","category":"course"},{"name":"T7Python","category":"skill"}]}'::jsonb) is not null, '建立 c_pub（公開，上限 5）');
select ok(public.api_create_community('{"name":"c_priv","category":"interest","description":"私密社群","max_members":3,"visibility":"private","tags":[{"name":"T7Hike","category":"interest"}]}'::jsonb) is not null, '建立 c_priv（私密，上限 3）');
select ok(public.api_create_community('{"name":"c_full","category":"skill","description":"小社群","max_members":2,"visibility":"public","tags":[]}'::jsonb) is not null, '建立 c_full（公開，上限 2）');
select ok(public.api_create_community('{"name":"c_rev","category":"project","description":"審核用","max_members":10,"visibility":"private","tags":[]}'::jsonb) is not null, '建立 c_rev（私密，上限 10）');
select ok(public.api_create_community(jsonb_build_object('name','c_long','category','language','description',repeat('字',50)||E'\n'||repeat('b',50),'max_members',10,'visibility','public','tags','[]'::jsonb)) is not null, '建立 c_long（description 含換行）');

select is(
  tests.keys(public.api_get_community(tests.t7_cid('c_pub'))),
  tests.sorted(array['id','name','avatar_url','category','excerpt','visibility','member_count','max_members','tags','member_preview','my_role','my_request_status','created_at','description','goal_text','creator','invite_code','has_pending_invite']),
  'CommunityDetail key 集合（18 個）');
select is(public.api_get_community(tests.t7_cid('c_pub')) ->> 'my_role', 'owner', '建立者成為 owner');
select is((public.api_get_community(tests.t7_cid('c_pub')) ->> 'member_count')::int, 1, '建立後 member_count = 1');
select is(tests.t7_names(public.api_get_community(tests.t7_cid('c_pub')) -> 'tags'), array['T7Calc','T7Python'], '標籤已寫入');
select ok((public.api_get_community(tests.t7_cid('c_pub')) ->> 'invite_code') ~ '^[A-Za-z0-9_-]{10}$', 'invite_code 為 10 字元 URL-safe');
select is(public.api_get_community(tests.t7_cid('c_pub')) -> 'creator' ->> 'username', 't_own', 'creator 是建立者');
select is(public.api_get_community(tests.t7_cid('c_pub')) -> 'my_request_status', 'null'::jsonb, 'my_request_status 預設 null');
select is(public.api_get_community(tests.t7_cid('c_pub')) -> 'has_pending_invite', 'false'::jsonb, 'has_pending_invite 預設 false');
select is(public.api_get_community(tests.t7_cid('c_long')) ->> 'excerpt', repeat('字',50) || repeat('b',30), 'excerpt：去除換行後取前 80 字');
select is(public.api_get_community(tests.t7_cid('c_pub')) ->> 'goal_text', '目標', 'goal_text');
select is(public.api_get_community(tests.t7_cid('c_priv')) ->> 'goal_text', '', 'goal_text 預設空字串');
select is(tests.keys(public.api_get_community(tests.t7_cid('c_pub')) -> 'member_preview' -> 0), tests.sorted(array['id','username','nickname','avatar_url','school','department','grade']), 'member_preview 元素 = UserSummary');

-- 建立時的驗證（順序：欄位 → 標籤；全部先於寫入）
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","max_members":5,"visibility":"public"}')$$), '422:validation_error', '缺 tags → 422');
select is(tests.api_error($$select public.api_create_community('{"category":"course","description":"d","max_members":5,"visibility":"public","tags":[]}')$$), '422:validation_error', '缺 name → 422');
select is(tests.api_error($$select public.api_create_community('{"name":"   ","category":"course","description":"d","max_members":5,"visibility":"public","tags":[]}')$$), '422:validation_error', 'name 全空白 → 422');
select is(tests.api_error(format($$select public.api_create_community(jsonb_build_object('name',%L,'category','course','description','d','max_members',5,'visibility','public','tags','[]'::jsonb))$$, repeat('n',51))), '422:validation_error', 'name 超過 50 字 → 422');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"nope","description":"d","max_members":5,"visibility":"public","tags":[]}')$$), '422:validation_error', 'category 不合法 → 422');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","max_members":1,"visibility":"public","tags":[]}')$$), '422:validation_error', 'max_members=1 → 422');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","max_members":501,"visibility":"public","tags":[]}')$$), '422:validation_error', 'max_members=501 → 422');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","max_members":2.5,"visibility":"public","tags":[]}')$$), '422:validation_error', 'max_members 非整數 → 422');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","max_members":"5","visibility":"public","tags":[]}')$$), '422:validation_error', 'max_members 非數字 → 422');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","max_members":5,"visibility":"hidden","tags":[]}')$$), '422:validation_error', 'visibility 不合法 → 422');
select is(tests.api_error(format($$select public.api_create_community(jsonb_build_object('name','x','category','course','description',%L,'max_members',5,'visibility','public','tags','[]'::jsonb))$$, repeat('d',2001))), '422:validation_error', 'description 超過 2000 字 → 422');
select is(tests.api_error(format($$select public.api_create_community(jsonb_build_object('name','x','category','course','description','d','goal_text',%L,'max_members',5,'visibility','public','tags','[]'::jsonb))$$, repeat('g',501))), '422:validation_error', 'goal_text 超過 500 字 → 422');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","max_members":5,"visibility":"public","tags":[{"name":"  ","category":"course"}]}')$$), '422:invalid_tag_name', '標籤名稱空白 → invalid_tag_name');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","max_members":5,"visibility":"public","tags":[{"name":"a","category":"trait"}]}')$$), '422:invalid_tag_category', '標籤類別不允許（trait）→ invalid_tag_category');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","max_members":5,"visibility":"public","tags":[{"name":"a","category":"need"}]}')$$), '422:invalid_tag_category', '標籤類別不允許（need）→ invalid_tag_category');
select is(tests.api_error($$select public.api_create_community(jsonb_build_object('name','x','category','course','description','d','max_members',5,'visibility','public','tags',(select jsonb_agg(jsonb_build_object('name','tg'||g,'category','course')) from generate_series(1,11) g)))$$), '422:too_many_tags', '標籤超過 10 個 → too_many_tags');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","max_members":5,"visibility":"public","tags":[{"name":"T7Dup","category":"course"},{"name":"t7dup","category":"course"}]}')$$), 'ok', '重複標籤去重後可建立');
select is((select count(*)::int from jsonb_array_elements(public.api_get_community(tests.t7_cid('x')) -> 'tags')), 1, '重複標籤只留一個');
select is(public.api_get_community(tests.t7_cid('x')) ->> 'name', 'x', 'name 已 strip');

select is(tests.api_error('select public.api_get_community(-1)'), '404:community_not_found', 'get 不存在 → 404');
select tests.logout();

-- ============================================================
-- 2. 推薦（尚無人加入，每個社群只有 owner 一人）
-- ============================================================
-- t_rec：have 課程 T7Calc（c_pub 的標籤＋category=course → 2+1），want 興趣 T7Hike（c_priv 的標籤 → 2）
insert into public.user_tags (user_id, tag_id, kind)
  select tests.pid('t_rec'), t.id, 'have' from public.tags t where t.category = 'course' and t.name_key = 't7calc';
insert into public.user_tags (user_id, tag_id, kind)
  select tests.pid('t_rec'), t.id, 'want' from public.tags t where t.category = 'interest' and t.name_key = 't7hike';

select tests.login_as(tests.pid('t_rec'));
select is(
  tests.t7_names_ord(public.api_get_recommended_communities(6)),
  array['c_pub','c_priv','x','c_long','c_full'],
  '推薦：分數 3 > 2，其後以成員數（同數 id 遞減）補位；私密且無分數的 c_rev 不補位');
select is(tests.t7_names_ord(public.api_get_recommended_communities(2)), array['c_pub','c_priv'], '推薦 limit=2');
select is(tests.t7_names_ord(public.api_get_recommended_communities(3)), array['c_pub','c_priv','x'], '推薦 limit=3：補位排在有分數者之後');
select is(jsonb_array_length(public.api_get_recommended_communities(0)), 1, '推薦 limit 夾到最小 1');
select is(jsonb_array_length(public.api_get_recommended_communities()), 5, '推薦預設 limit=6（此時共 5 筆）');
select is(tests.keys(public.api_get_recommended_communities(1) -> 0),
  tests.sorted(array['id','name','avatar_url','category','excerpt','visibility','member_count','max_members','tags','member_preview','my_role','my_request_status','created_at']),
  'CommunitySummary key 集合（13 個）');
select is(public.api_get_recommended_communities(1) -> 0 -> 'invite_code', null, 'CommunitySummary 不含 invite_code');
select is(public.api_join_community(tests.t7_cid('c_full'), '{}') ->> 'status', 'joined', 't_rec 加入 c_full');
select is(tests.t7_names_ord(public.api_get_recommended_communities(6)), array['c_pub','c_priv','x','c_long'], '推薦排除已加入的社群');
select tests.logout();

-- 沒有任何標籤的人：只有補位（公開社群，成員數遞減、id 遞減）
select tests.login_as(tests.pid('t_out'));
select is(tests.t7_names_ord(public.api_get_recommended_communities(6)), array['c_full','x','c_long','c_pub'], '無標籤：成員數最多的公開社群補位（c_full 已有 2 人）');
select tests.logout();

-- ============================================================
-- 3. 列表（所有社群各只有 owner 一人，c_full 有 2 人）
-- ============================================================
select tests.login_as(tests.pid('t_out'));
select is(tests.keys(public.api_list_communities('{}')), tests.sorted(array['items','total','page','page_size']), 'Page key 集合');
select is((public.api_list_communities('{}') ->> 'total')::int, 6, '列表 total（含 x）');
select is(tests.t7_names_ord(public.api_list_communities('{}')), array['c_full','x','c_long','c_rev','c_priv','c_pub'], '預設 popular：成員數遞減、同數 id 遞減');
select is(tests.t7_names_ord(public.api_list_communities('{"sort":"newest"}')), array['x','c_long','c_rev','c_full','c_priv','c_pub'], 'sort=newest：created_at 遞減，同時間 id 遞減');
select is(tests.t7_names(public.api_list_communities('{"q":"C_P"}')), array['c_priv','c_pub'], 'q：不分大小寫，比對名稱');
select is(tests.t7_names(public.api_list_communities('{"q":"私密"}')), array['c_priv'], 'q：比對 description');
select is(tests.t7_names(public.api_list_communities('{"q":"7cal"}')), array['c_pub'], 'q：比對標籤 name_key');
select is(tests.t7_names(public.api_list_communities('{"q":"%"}')), '{}'::text[], 'q：% 不是萬用字元');
select is(tests.t7_names(public.api_list_communities('{"category":"interest"}')), array['c_priv'], 'category 篩選');
select is(tests.t7_names(public.api_list_communities('{"tag":" T7PYTHON "}')), array['c_pub'], 'tag：strip＋不分大小寫，需完全相等');
select is(tests.t7_names(public.api_list_communities('{"tag":"t7pyth"}')), '{}'::text[], 'tag：部分字串不算');
select is(tests.t7_names(public.api_list_communities('{"visibility":"private"}')), array['c_priv','c_rev'], 'visibility 篩選');
select is(tests.t7_names(public.api_list_communities('{"mine":true}')), '{}'::text[], 'mine：沒加入任何社群');
select is(public.api_list_communities('{"page":2,"page_size":4}') ->> 'total', '6', '分頁：total 不受 page 影響');
select is(jsonb_array_length(public.api_list_communities('{"page":2,"page_size":4}') -> 'items'), 2, '分頁：第 2 頁剩 2 筆');
select is(tests.t7_names_ord(public.api_list_communities('{"page":2,"page_size":4}')), array['c_priv','c_pub'], '分頁：順序延續');
select is(jsonb_array_length(public.api_list_communities('{"page":9}') -> 'items'), 0, '分頁：超出範圍 → 空 items');
select is((public.api_list_communities('{"page":9}') ->> 'page')::int, 9, '分頁：回傳請求的 page');
select is((public.api_list_communities('{"page_size":999}') ->> 'page_size')::int, 50, 'page_size 夾到 50');
select tests.logout();

select tests.login_as(tests.pid('t_own'));
select is(tests.t7_names_ord(public.api_list_communities('{"mine":true}')), array['x','c_long','c_rev','c_full','c_priv','c_pub'], 'mine：依我的加入時間新→舊（同時間以成員資料 id 遞減）');
select tests.logout();

-- ============================================================
-- 4. 加入：公開、額滿、already_member 的先後
-- ============================================================
select tests.login_as(tests.pid('t_mem'));
select is(tests.keys(public.api_join_community(tests.t7_cid('c_pub'), '{}')), tests.sorted(array['status','community']), 'JoinOut key 集合');
select is(tests.t7_n('c_pub'), 2, 'M 加入 c_pub 後 2 人');
select is(tests.api_error(format('select public.api_join_community(%s, ''{}'')', tests.t7_cid('c_pub'))), '409:already_member', '已是成員 → already_member');
select is(public.api_get_community(tests.t7_cid('c_pub')) ->> 'my_role', 'member', 'M 的 my_role = member');
select is(public.api_get_community(tests.t7_cid('c_pub')) -> 'invite_code', 'null'::jsonb, '一般成員看不到 invite_code');
select is(tests.api_error('select public.api_join_community(-1, ''{}'')'), '404:community_not_found', 'join 不存在 → 404');
select tests.login_as(tests.pid('t_adm'));
select is(public.api_join_community(tests.t7_cid('c_pub'), '{}') ->> 'status', 'joined', 'A 加入 c_pub');
select tests.login_as(tests.pid('t_u1'));
select is(public.api_join_community(tests.t7_cid('c_pub'), '{}') ->> 'status', 'joined', 'u1 加入 c_pub');
select tests.login_as(tests.pid('t_u2'));
select is(public.api_join_community(tests.t7_cid('c_pub'), '{}') ->> 'status', 'joined', 'u2 加入 c_pub（5/5）');
select tests.login_as(tests.pid('t_u3'));
select is(tests.api_error(format('select public.api_join_community(%s, ''{}'')', tests.t7_cid('c_pub'))), '409:community_full', '額滿 → community_full');
select tests.login_as(tests.pid('t_mem'));
select is(tests.api_error(format('select public.api_join_community(%s, ''{}'')', tests.t7_cid('c_pub'))), '409:already_member', '額滿時成員重複加入 → already_member 先於 community_full');
select tests.login_as(tests.pid('t_u3'));
select is(tests.api_error(format('select public.api_join_community(%s, jsonb_build_object(''message'', %L))', tests.t7_cid('c_pub'), repeat('m', 301))), '422:validation_error', 'message 超過 300 字 → 422（先於社群檢查）');
select is(tests.api_error(format('select public.api_join_community(%s, ''{"message":5}'')', tests.t7_cid('c_pub'))), '422:validation_error', 'message 非字串 → 422');

-- 更新上限：不得低於現有人數；放寬後再加入
select tests.login_as(tests.pid('t_own'));
select is(tests.api_error(format('select public.api_update_community(%s, ''{"max_members":3}'')', tests.t7_cid('c_pub'))), '409:max_below_members', '上限低於成員數 → max_below_members');
select is(tests.api_error(format('select public.api_update_community(%s, ''{"max_members":5}'')', tests.t7_cid('c_pub'))), 'ok', '上限等於成員數可以');
select is(public.api_update_community(tests.t7_cid('c_pub'), '{"max_members":8}') ->> 'max_members', '8', '上限放寬到 8');
select tests.login_as(tests.pid('t_u3'));
select is(public.api_join_community(tests.t7_cid('c_pub'), '{}') ->> 'status', 'joined', 'u3 加入 c_pub');
select tests.login_as(tests.pid('t_u4'));
select is(public.api_join_community(tests.t7_cid('c_pub'), '{}') ->> 'status', 'joined', 'u4 加入 c_pub（7/8）');
select tests.logout();

-- member_preview：最多 5 位、owner 優先（即使 owner 的加入時間較晚），其餘依加入時間、id
update public.community_members set joined_at = joined_at + interval '1 hour'
  where role = 'owner' and community_id = tests.t7_cid('c_pub');
select tests.login_as(tests.pid('t_out'));
select is(jsonb_array_length(public.api_get_community(tests.t7_cid('c_pub')) -> 'member_preview'), 5, 'member_preview 最多 5 位（共 7 位成員）');
select is(public.api_get_community(tests.t7_cid('c_pub')) ->> 'member_count', '7', 'member_count 為實際人數');
select is(
  tests.t7_uids(public.api_get_community(tests.t7_cid('c_pub')) -> 'member_preview'),
  array[tests.pid('t_own'), tests.pid('t_mem'), tests.pid('t_adm'), tests.pid('t_u1'), tests.pid('t_u2')],
  'member_preview：owner 第一，其餘依加入順序');
select is((tests.t7_names_ord(public.api_list_communities('{}')))[1], 'c_pub', 'popular：成員最多的 c_pub 排第一');
select tests.logout();

-- ============================================================
-- 5. 私密社群：邀請碼、申請、額滿、邀請（c_priv，上限 3）
-- ============================================================
select tests.login_as(tests.pid('t_out'));
select is(public.api_get_community(tests.t7_cid('c_priv')) ->> 'name', 'c_priv', '私密社群非成員也能看簡介');
select is(public.api_get_community(tests.t7_cid('c_priv')) -> 'invite_code', 'null'::jsonb, '非成員看不到 invite_code');
select is(public.api_get_community(tests.t7_cid('c_priv')) -> 'my_role', 'null'::jsonb, '非成員 my_role = null');
select is(tests.api_error(format('select public.api_list_members(%s)', tests.t7_cid('c_priv'))), '403:not_member', '私密社群非成員列成員 → not_member');
select is(public.api_join_community(tests.t7_cid('c_priv'), '{"message":"請讓我加入"}') ->> 'status', 'pending', '私密無邀請碼 → pending');
select is(public.api_get_community(tests.t7_cid('c_priv')) ->> 'my_request_status', 'pending', '申請後 my_request_status = pending');
select is(tests.api_error(format('select public.api_join_community(%s, ''{}'')', tests.t7_cid('c_priv'))), '409:request_pending', '重複申請 → request_pending');
select is(tests.t7_n('c_priv'), 1, '申請不佔名額');

select tests.login_as(tests.pid('t_u1'));
select is(public.api_join_community(tests.t7_cid('c_priv'), '{"invite_code":"wrongcode"}') ->> 'status', 'pending', '邀請碼錯誤 → pending');
select tests.login_as(tests.pid('t_u2'));
select is(public.api_join_community(tests.t7_cid('c_priv'), jsonb_build_object('invite_code', tests.t7_code('c_priv'))) ->> 'status', 'joined', '邀請碼正確 → 直接加入');
select tests.login_as(tests.pid('t_u1'));
select is(public.api_join_community(tests.t7_cid('c_priv'), jsonb_build_object('invite_code', tests.t7_code('c_priv'))) ->> 'status', 'joined', '有 pending 申請的人拿到邀請碼 → 直接加入');
select is(public.api_get_community(tests.t7_cid('c_priv')) ->> 'my_request_status', null, '加入後 my_request_status = null');
select tests.logout();
select is(tests.t7_rst('c_priv', 't_u1', 'request'), 'approved', '直接加入時，自己的 pending 申請標為 approved');
select is(tests.t7_n('c_priv'), 3, 'c_priv 3/3');

-- member_id：看別人時只回公開社群＋我也在的私密社群（u1 在 c_pub 與 c_priv）
select tests.login_as(tests.pid('t_out'));
select is(tests.t7_names(public.api_list_communities(jsonb_build_object('member_id', tests.pid('t_u1')))), array['c_pub'], 'member_id：非成員看不到對方的私密社群');
select tests.login_as(tests.pid('t_own'));
select is(tests.t7_names(public.api_list_communities(jsonb_build_object('member_id', tests.pid('t_u1')))), array['c_priv','c_pub'], 'member_id：我也在的私密社群看得到');
select is(tests.t7_names(public.api_list_communities(jsonb_build_object('member_id', tests.pid('t_out')))), '{}'::text[], 'member_id：對方沒加入任何社群');

-- 額滿：invite 與 request 都過不了第 1 條規則
select tests.login_as(tests.pid('t_u3'));
select is(tests.api_error(format('select public.api_join_community(%s, ''{}'')', tests.t7_cid('c_priv'))), '409:community_full', '私密社群額滿 → community_full（先於建立申請）');
select tests.login_as(tests.pid('t_own'));
select is(jsonb_array_length(public.api_list_join_requests(tests.t7_cid('c_priv'))), 1, '待處理申請只有 t_out');
select is(tests.api_error(format('select public.api_approve_join_request(%s, %s)', tests.t7_cid('c_priv'), tests.t7_req('c_priv', 't_out', 'request'))), '409:community_full', 'approve 時額滿 → community_full');
select tests.logout();
select is(tests.t7_rst('c_priv', 't_out', 'request'), 'pending', 'approve 失敗後申請仍為 pending');

-- 邀請：額滿時 join／accept 都被擋；有空位後以 join 走規則 2
select tests.login_as(tests.pid('t_own'));
select is(tests.keys(public.api_invite_member(tests.t7_cid('c_priv'), jsonb_build_object('user_id', tests.pid('t_inv')))),
  tests.sorted(array['id','community','user','direction','message','status','created_at']), 'JoinRequest key 集合');
select tests.login_as(tests.pid('t_inv'));
select is(tests.api_error(format('select public.api_join_community(%s, ''{}'')', tests.t7_cid('c_priv'))), '409:community_full', '有 pending invite 但額滿 → community_full 先於規則 2');
select is(tests.api_error(format('select public.api_accept_community_invite(%s)', tests.t7_req('c_priv', 't_inv', 'invite'))), '409:community_full', 'accept 時額滿 → community_full');
select tests.logout();
select is(tests.t7_rst('c_priv', 't_inv', 'invite'), 'pending', 'accept 失敗後邀請仍為 pending');

select tests.login_as(tests.pid('t_u2'));
select is(tests.api_error(format('select public.api_leave_community(%s)', tests.t7_cid('c_priv'))), 'ok', 'u2 退出 c_priv');
select tests.login_as(tests.pid('t_inv'));
select is(jsonb_array_length(public.api_list_my_community_invites()), 1, '我的邀請：1 筆');
select is(public.api_get_community(tests.t7_cid('c_priv')) ->> 'has_pending_invite', 'true', 'has_pending_invite = true');
select is(public.api_join_community(tests.t7_cid('c_priv'), '{}') ->> 'status', 'joined', '規則 2：有 pending invite → 私密社群也直接加入');
select is(jsonb_array_length(public.api_list_my_community_invites()), 0, '加入後邀請不再 pending');
select tests.logout();
select is(tests.t7_rst('c_priv', 't_inv', 'invite'), 'approved', 'invite 標為 approved');

-- ============================================================
-- 6. 成員列表、角色、移除、退出（c_pub：O、M、A、u1、u2、u3、u4）
-- ============================================================
select tests.login_as(tests.pid('t_out'));
select is(tests.t7_unames(public.api_list_members(tests.t7_cid('c_pub'))), array['t_own','t_mem','t_adm','t_u1','t_u2','t_u3','t_u4'], '公開社群非成員可看成員；owner 排第一，其餘依加入順序');
select is(tests.keys(public.api_list_members(tests.t7_cid('c_pub')) -> 0), tests.sorted(array['user','role','joined_at']), 'Member key 集合');
select is(tests.api_error('select public.api_list_members(-1)'), '404:community_not_found', 'list_members 不存在 → 404');

select tests.login_as(tests.pid('t_adm'));
select is(tests.api_error(format('select public.api_update_member_role(%s, %s, ''{"role":"admin"}'')', tests.t7_cid('c_pub'), tests.pid('t_u1'))), '403:not_owner', '非 owner 改角色 → not_owner');
select tests.login_as(tests.pid('t_own'));
select is(public.api_update_member_role(tests.t7_cid('c_pub'), tests.pid('t_adm'), '{"role":"admin"}') ->> 'role', 'admin', 'owner 把 A 升為 admin');
select is(tests.api_error(format('select public.api_update_member_role(%s, %s, ''{"role":"admin"}'')', tests.t7_cid('c_pub'), tests.pid('t_own'))), '400:cannot_change_owner', '不能變更 owner 的角色');
select is(tests.api_error(format('select public.api_update_member_role(%s, %s, ''{"role":"admin"}'')', tests.t7_cid('c_pub'), tests.pid('t_out'))), '404:member_not_found', '非成員 → member_not_found');
select is(tests.api_error(format('select public.api_update_member_role(%s, %s, ''{"role":"owner"}'')', tests.t7_cid('c_pub'), tests.pid('t_u1'))), '422:validation_error', 'role=owner 不合法 → 422');
select is(tests.api_error(format('select public.api_update_member_role(%s, %s, ''{}'')', tests.t7_cid('c_pub'), tests.pid('t_u1'))), '422:validation_error', '缺 role → 422');
select is(tests.api_error(format('select public.api_update_member_role(-1, %s, ''{"role":"admin"}'')', tests.pid('t_u1'))), '404:community_not_found', '角色：社群不存在 → 404');
select is(tests.t7_roles(public.api_list_members(tests.t7_cid('c_pub'))), array['owner','admin','member','member','member','member','member'], '成員順序：owner → admin → member');
select is(tests.t7_unames(public.api_list_members(tests.t7_cid('c_pub'))), array['t_own','t_adm','t_mem','t_u1','t_u2','t_u3','t_u4'], 'admin 排在 member 之前');

-- 移除（角色階層）
select tests.login_as(tests.pid('t_mem'));
select is(tests.api_error(format('select public.api_remove_member(%s, %s)', tests.t7_cid('c_pub'), tests.pid('t_u1'))), '403:not_admin', '一般成員移除 → not_admin');
select tests.login_as(tests.pid('t_adm'));
select is(tests.api_error(format('select public.api_remove_member(%s, %s)', tests.t7_cid('c_pub'), tests.pid('t_own'))), '400:cannot_remove_owner', 'admin 移除 owner → cannot_remove_owner');
select tests.login_as(tests.pid('t_own'));
select is(tests.api_error(format('select public.api_remove_member(%s, %s)', tests.t7_cid('c_pub'), tests.pid('t_own'))), '400:cannot_remove_owner', 'owner 移除自己 → cannot_remove_owner');
select is(public.api_update_member_role(tests.t7_cid('c_pub'), tests.pid('t_u1'), '{"role":"admin"}') ->> 'role', 'admin', 'owner 把 u1 升為 admin');
select tests.login_as(tests.pid('t_adm'));
select is(tests.api_error(format('select public.api_remove_member(%s, %s)', tests.t7_cid('c_pub'), tests.pid('t_u1'))), '403:cannot_remove_admin', 'admin 移除 admin → cannot_remove_admin');
select is(tests.api_error(format('select public.api_remove_member(%s, %s)', tests.t7_cid('c_pub'), tests.pid('t_out'))), '404:member_not_found', '移除非成員 → member_not_found');
select is(tests.api_error(format('select public.api_remove_member(%s, %s)', tests.t7_cid('c_pub'), tests.pid('t_u3'))), 'ok', 'admin 可移除一般成員');
select tests.login_as(tests.pid('t_own'));
select is(tests.api_error(format('select public.api_remove_member(%s, %s)', tests.t7_cid('c_pub'), tests.pid('t_u1'))), 'ok', 'owner 可移除 admin');
select is(tests.api_error(format('select public.api_remove_member(-1, %s)', tests.pid('t_u1'))), '404:community_not_found', '移除：社群不存在 → 404');
select is(tests.t7_n('c_pub'), 5, '移除後 c_pub 剩 5 人');

-- 退出
select is(tests.api_error(format('select public.api_leave_community(%s)', tests.t7_cid('c_pub'))), '400:owner_cannot_leave', 'owner 不能退出');
select tests.login_as(tests.pid('t_out'));
select is(tests.api_error(format('select public.api_leave_community(%s)', tests.t7_cid('c_pub'))), '403:not_member', '非成員退出 → not_member');
select is(tests.api_error('select public.api_leave_community(-1)'), '404:community_not_found', '退出不存在 → 404');
select tests.login_as(tests.pid('t_u4'));
select is(tests.api_error(format('select public.api_leave_community(%s)', tests.t7_cid('c_pub'))), 'ok', '成員可退出');
select is(tests.t7_n('c_pub'), 4, '退出後 c_pub 剩 4 人');
select tests.logout();

-- ============================================================
-- 7. 入會申請審核與邀請（c_rev，私密，上限 10）
-- ============================================================
select tests.login_as(tests.pid('t_out'));
select is(public.api_join_community(tests.t7_cid('c_rev'), '{"message":"我想加入"}') ->> 'status', 'pending', 'X 申請 c_rev');
select tests.login_as(tests.pid('t_u1'));
select is(public.api_join_community(tests.t7_cid('c_rev'), '{}') ->> 'status', 'pending', 'u1 申請 c_rev');
select tests.login_as(tests.pid('t_u2'));
select is(public.api_join_community(tests.t7_cid('c_rev'), '{}') ->> 'status', 'pending', 'u2 申請 c_rev');
select tests.login_as(tests.pid('t_u3'));
select is(public.api_join_community(tests.t7_cid('c_rev'), '{}') ->> 'status', 'pending', 'u3 申請 c_rev');

select tests.login_as(tests.pid('t_own'));
select is(tests.keys(public.api_invite_member(tests.t7_cid('c_rev'), jsonb_build_object('user_id', tests.pid('t_u4')))),
  tests.sorted(array['id','community','user','direction','message','status','created_at']), 'invite 回傳 JoinRequest');
select is(tests.t7_unames(public.api_list_join_requests(tests.t7_cid('c_rev'))), array['t_u4','t_u3','t_u2','t_u1','t_out'], '待處理列表：request 與 invite 都有，新→舊（同時間 id 遞減）');
select is(public.api_list_join_requests(tests.t7_cid('c_rev')) -> 0 ->> 'direction', 'invite', '列表含 direction=invite');
select is(public.api_list_join_requests(tests.t7_cid('c_rev')) -> 4 ->> 'message', '我想加入', '申請訊息原樣保存');
select is(public.api_list_join_requests(tests.t7_cid('c_rev')) -> 4 -> 'community', jsonb_build_object('id', tests.t7_cid('c_rev'), 'name', 'c_rev'), 'JoinRequest.community = {id,name}');

select is(tests.api_error(format('select public.api_approve_join_request(%s, %s)', tests.t7_cid('c_rev'), tests.t7_req('c_rev', 't_u4', 'invite'))), '400:not_a_request', 'approve 邀請列 → not_a_request');
select is(tests.api_error(format('select public.api_reject_join_request(%s, %s)', tests.t7_cid('c_rev'), tests.t7_req('c_rev', 't_u4', 'invite'))), '400:not_a_request', 'reject 邀請列 → not_a_request');
select is(tests.api_error(format('select public.api_approve_join_request(%s, %s)', tests.t7_cid('c_priv'), tests.t7_req('c_rev', 't_u1', 'request'))), '404:request_not_found', '申請屬於別的社群 → request_not_found');
select is(tests.api_error(format('select public.api_approve_join_request(%s, 999999)', tests.t7_cid('c_rev'))), '404:request_not_found', 'approve 不存在的申請 → request_not_found');
select is(tests.api_error('select public.api_approve_join_request(-1, 1)'), '404:community_not_found', 'approve：社群不存在 → 404');
select is(public.api_approve_join_request(tests.t7_cid('c_rev'), tests.t7_req('c_rev', 't_out', 'request')) ->> 'status', 'approved', 'approve → approved');
select is(tests.api_error(format('select public.api_approve_join_request(%s, %s)', tests.t7_cid('c_rev'), tests.t7_req('c_rev', 't_out', 'request'))), '409:request_not_pending', '重複 approve → request_not_pending');
select is(tests.api_error(format('select public.api_reject_join_request(%s, %s)', tests.t7_cid('c_rev'), tests.t7_req('c_rev', 't_out', 'request'))), '409:request_not_pending', 'approve 後 reject → request_not_pending');
select is(public.api_reject_join_request(tests.t7_cid('c_rev'), tests.t7_req('c_rev', 't_u1', 'request')) ->> 'status', 'rejected', 'reject → rejected');
select is(tests.api_error(format('select public.api_reject_join_request(%s, %s)', tests.t7_cid('c_rev'), tests.t7_req('c_rev', 't_u1', 'request'))), '409:request_not_pending', '重複 reject → request_not_pending');
select is(tests.t7_n('c_rev'), 2, 'approve 後 c_rev 2 人（owner＋X）');
select is(tests.t7_unames(public.api_list_join_requests(tests.t7_cid('c_rev'))), array['t_u4','t_u3','t_u2'], '處理過的不再列出');
select tests.login_as(tests.pid('t_mem'));
select is(tests.api_error(format('select public.api_list_join_requests(%s)', tests.t7_cid('c_rev'))), '403:not_admin', '非成員列申請 → not_admin');
select is(tests.api_error(format('select public.api_approve_join_request(%s, %s)', tests.t7_cid('c_rev'), tests.t7_req('c_rev', 't_u2', 'request'))), '403:not_admin', '非管理員 approve → not_admin（先於申請檢查）');
select is(tests.api_error(format('select public.api_reject_join_request(%s, %s)', tests.t7_cid('c_rev'), tests.t7_req('c_rev', 't_u2', 'request'))), '403:not_admin', '非管理員 reject → not_admin');
select is(tests.api_error(format('select public.api_invite_member(%s, %L)', tests.t7_cid('c_rev'), jsonb_build_object('user_id', tests.pid('t_u5')))), '403:not_admin', '非管理員 invite → not_admin');
select tests.login_as(tests.pid('t_out'));
select is(public.api_get_community(tests.t7_cid('c_rev')) ->> 'my_role', 'member', 'approve 後 X 成為成員');
select is(tests.api_error(format('select public.api_list_join_requests(%s)', tests.t7_cid('c_rev'))), '403:not_admin', '一般成員列申請 → not_admin');

-- 被 reject 後可以重新申請
select tests.login_as(tests.pid('t_u1'));
select is(public.api_get_community(tests.t7_cid('c_rev')) ->> 'my_request_status', null, 'reject 後 my_request_status = null');
select is(public.api_join_community(tests.t7_cid('c_rev'), '{}') ->> 'status', 'pending', '被 reject 後可重新申請');

-- invite 的各種錯誤
select tests.login_as(tests.pid('t_own'));
select is(tests.api_error(format('select public.api_invite_member(%s, ''{"user_id":-5}'')', tests.t7_cid('c_rev'))), '422:validation_error', 'user_id 不合法 → 422');
select is(tests.api_error(format('select public.api_invite_member(%s, ''{}'')', tests.t7_cid('c_rev'))), '422:validation_error', '缺 user_id → 422');
select is(tests.api_error(format('select public.api_invite_member(%s, ''{"user_id":999999}'')', tests.t7_cid('c_rev'))), '404:user_not_found', '邀請不存在的人 → user_not_found');
select is(tests.api_error(format('select public.api_invite_member(%s, %L)', tests.t7_cid('c_rev'), jsonb_build_object('user_id', tests.pid('t_off')))), '404:user_not_found', '邀請停用的人 → user_not_found');
select is(tests.api_error(format('select public.api_invite_member(%s, %L)', tests.t7_cid('c_rev'), jsonb_build_object('user_id', tests.pid('t_out')))), '409:already_member', '邀請成員 → already_member');
select is(tests.api_error(format('select public.api_invite_member(%s, %L)', tests.t7_cid('c_rev'), jsonb_build_object('user_id', tests.pid('t_u2')))), '409:request_pending', '對方有 pending 申請 → request_pending');
select is(tests.api_error(format('select public.api_invite_member(%s, %L)', tests.t7_cid('c_rev'), jsonb_build_object('user_id', tests.pid('t_u4')))), '409:request_pending', '重複邀請 → request_pending');
select is(tests.api_error(format('select public.api_invite_member(-1, %L)', jsonb_build_object('user_id', tests.pid('t_u4')))), '404:community_not_found', 'invite：社群不存在 → 404');

-- 被邀請者：列表、accept、decline
select tests.login_as(tests.pid('t_u4'));
select is(tests.keys(public.api_list_my_community_invites() -> 0), tests.sorted(array['id','community','user','direction','message','status','created_at']), '我的邀請：JoinRequest key 集合');
select is(public.api_list_my_community_invites() -> 0 ->> 'direction', 'invite', '只列 direction=invite');
select tests.login_as(tests.pid('t_u2'));
select is(jsonb_array_length(public.api_list_my_community_invites()), 0, '自己送出的申請不會出現在我的邀請');
select is(tests.api_error(format('select public.api_accept_community_invite(%s)', tests.t7_req('c_rev', 't_u4', 'invite'))), '404:request_not_found', 'accept 別人的邀請 → request_not_found');
select is(tests.api_error(format('select public.api_decline_community_invite(%s)', tests.t7_req('c_rev', 't_u4', 'invite'))), '404:request_not_found', 'decline 別人的邀請 → request_not_found');
select is(tests.api_error(format('select public.api_accept_community_invite(%s)', tests.t7_req('c_rev', 't_u2', 'request'))), '404:request_not_found', 'accept 自己的「申請」（direction≠invite）→ request_not_found');
select is(tests.api_error('select public.api_accept_community_invite(-1)'), '404:request_not_found', 'accept 不存在 → request_not_found');
select tests.login_as(tests.pid('t_u4'));
select is(public.api_decline_community_invite(tests.t7_req('c_rev', 't_u4', 'invite')) ->> 'status', 'rejected', 'decline → rejected');
select is(tests.api_error(format('select public.api_decline_community_invite(%s)', tests.t7_req('c_rev', 't_u4', 'invite'))), '409:request_not_pending', '重複 decline → request_not_pending');
select is(tests.api_error(format('select public.api_accept_community_invite(%s)', tests.t7_req('c_rev', 't_u4', 'invite'))), '409:request_not_pending', 'decline 後 accept → request_not_pending');
select is(tests.t7_n('c_rev'), 2, 'decline 不佔名額');
select tests.login_as(tests.pid('t_own'));
select is(public.api_invite_member(tests.t7_cid('c_rev'), jsonb_build_object('user_id', tests.pid('t_u4'))) ->> 'direction', 'invite', 'decline 之後可再邀請');
select tests.login_as(tests.pid('t_u4'));
select is(public.api_accept_community_invite(tests.t7_req('c_rev', 't_u4', 'invite')) ->> 'status', 'approved', 'accept → approved');
select is(public.api_get_community(tests.t7_cid('c_rev')) ->> 'my_role', 'member', 'accept 後成為成員');
select is(tests.t7_n('c_rev'), 3, 'accept 後 c_rev 3 人');
select tests.logout();

-- ============================================================
-- 8. 邀請碼
-- ============================================================
select tests.login_as(tests.pid('t_out'));
select is(tests.api_error(format('select public.api_regenerate_invite_code(%s)', tests.t7_cid('c_rev'))), '403:not_admin', '一般成員重產邀請碼 → not_admin');
select is(public.api_get_community(tests.t7_cid('c_rev')) -> 'invite_code', 'null'::jsonb, '一般成員看不到 invite_code');
select tests.login_as(tests.pid('t_own'));
select is(tests.api_error('select public.api_regenerate_invite_code(-1)'), '404:community_not_found', '重產：社群不存在 → 404');
select tests.logout();
select is(tests.t7_code('c_rev') ~ '^[A-Za-z0-9_-]{10}$', true, '重產前的邀請碼格式');
select set_config('t7.old', tests.t7_code('c_rev'), true);
select tests.login_as(tests.pid('t_own'));
select is(tests.keys(public.api_regenerate_invite_code(tests.t7_cid('c_rev'))), array['invite_code'], 'InviteCodeOut key 集合');
select isnt(public.api_get_community(tests.t7_cid('c_rev')) ->> 'invite_code', current_setting('t7.old'), '重產後邀請碼改變');
select is(public.api_get_community(tests.t7_cid('c_rev')) ->> 'invite_code', tests.t7_code('c_rev'), 'owner 看得到最新邀請碼');
select tests.login_as(tests.pid('t_u5'));
select is(public.api_join_community(tests.t7_cid('c_rev'), jsonb_build_object('invite_code', current_setting('t7.old'))) ->> 'status', 'pending', '舊邀請碼失效 → pending');
select is(tests.api_error(format('select public.api_join_community(%s, ''{}'')', tests.t7_cid('c_rev'))), '409:request_pending', 'u5 已有 pending 申請');
select tests.login_as(tests.pid('t_adm'));
select is(public.api_regenerate_invite_code(tests.t7_cid('c_pub')) ->> 'invite_code' ~ '^[A-Za-z0-9_-]{10}$', true, 'admin 也能重產邀請碼');
select is(public.api_get_community(tests.t7_cid('c_pub')) ->> 'invite_code', tests.t7_code('c_pub'), 'admin 看得到 invite_code');
select tests.logout();

-- ============================================================
-- 9. 更新社群（c_pub：O、A(admin)、M、u2）
-- ============================================================
select tests.login_as(tests.pid('t_mem'));
select is(tests.api_error(format('select public.api_update_community(%s, ''{"name":"zz"}'')', tests.t7_cid('c_pub'))), '403:not_admin', '一般成員更新 → not_admin');
select tests.login_as(tests.pid('t_adm'));
select is(tests.api_error('select public.api_update_community(-1, ''{"name":"zz"}'')'), '404:community_not_found', '更新不存在 → 404');
select is(tests.api_error('select public.api_update_community(-1, ''{"name":"   "}'')'), '422:validation_error', '欄位格式先於 404');
select is(tests.api_error(format('select public.api_update_community(%s, ''{"max_members":3}'')', tests.t7_cid('c_pub'))), '409:max_below_members', '更新：max_below_members（4 人）');
select is(tests.api_error(format('select public.api_update_community(%s, ''{"category":"x"}'')', tests.t7_cid('c_pub'))), '422:validation_error', '更新：category 不合法 → 422');
select is(tests.api_error(format('select public.api_update_community(%s, ''{"visibility":"x"}'')', tests.t7_cid('c_pub'))), '422:validation_error', '更新：visibility 不合法 → 422');
select is(tests.api_error(format('select public.api_update_community(%s, ''{"tags":[{"name":"a","category":"trait"}]}'')', tests.t7_cid('c_pub'))), '422:invalid_tag_category', '更新：標籤類別不允許');
select is(tests.api_error(format('select public.api_update_community(%s, ''{"tags":"x"}'')', tests.t7_cid('c_pub'))), '422:validation_error', '更新：tags 非陣列 → 422');
select is(tests.t7_names(public.api_get_community(tests.t7_cid('c_pub')) -> 'tags'), array['T7Calc','T7Python'], '失敗的更新不影響標籤');
select is(public.api_update_community(tests.t7_cid('c_pub'), '{"description":"新的簡介","goal_text":"","tags":[{"name":"T7Calc","category":"course"},{"name":"T7Chess","category":"interest"}]}') ->> 'description', '新的簡介', 'admin 可更新');
select is(tests.t7_names(public.api_get_community(tests.t7_cid('c_pub')) -> 'tags'), array['T7Calc','T7Chess'], 'tags 整組取代');
select is(public.api_get_community(tests.t7_cid('c_pub')) ->> 'name', 'c_pub', '沒帶的欄位保持原值');
select is(public.api_get_community(tests.t7_cid('c_pub')) ->> 'goal_text', '', 'goal_text 可清空');
select is(public.api_get_community(tests.t7_cid('c_pub')) ->> 'max_members', '8', 'max_members 沒帶就不變');
select is(public.api_update_community(tests.t7_cid('c_pub'), '{"tags":[]}') -> 'tags', '[]'::jsonb, 'tags=[] 清空標籤');
select is(public.api_update_community(tests.t7_cid('c_pub'), '{"avatar_url":"https://abc.supabase.co/storage/v1/object/public/images/u1/a.png"}') ->> 'avatar_url', 'https://abc.supabase.co/storage/v1/object/public/images/u1/a.png', '更新 avatar_url');
select is(public.api_update_community(tests.t7_cid('c_pub'), '{"avatar_url":null}') -> 'avatar_url', 'null'::jsonb, 'avatar_url=null 清除頭像');
select is(tests.api_error(format($$select public.api_update_community(%s, '{"avatar_url":"javascript:alert(1)"}')$$, tests.t7_cid('c_pub'))), '422:validation_error', 'update_community：avatar_url 不接受 javascript: → 422');
select is(tests.api_error(format($$select public.api_update_community(%s, '{"avatar_url":"http://example.test/a.png"}')$$, tests.t7_cid('c_pub'))), '422:validation_error', 'update_community：avatar_url 不接受 http: → 422');
select is(tests.api_error(format($$select public.api_update_community(%s, '{"avatar_url":"//evil.test/a.png"}')$$, tests.t7_cid('c_pub'))), '422:validation_error', 'update_community：avatar_url 不接受 protocol-relative → 422');
select is(tests.api_error($$select public.api_create_community('{"name":"x","category":"course","description":"d","avatar_url":"data:image/png;base64,AAAA","max_members":5,"visibility":"public","tags":[]}')$$), '422:validation_error', 'create_community：avatar_url 不接受 data: → 422');
select is(public.api_update_community(tests.t7_cid('c_pub'), '{"avatar_url":"/demo/communities/a.png"}') ->> 'avatar_url', '/demo/communities/a.png', 'update_community：avatar_url 接受 /demo/ 路徑');
select is(public.api_update_community(tests.t7_cid('c_pub'), '{"avatar_url":null}') -> 'avatar_url', 'null'::jsonb, 'avatar_url=null 再清除');
select is(public.api_update_community(tests.t7_cid('c_pub'), '{"name":"  c_pub2  ","visibility":"private","max_members":4}') ->> 'name', 'c_pub2', '更新 name（strip）');
select is(public.api_get_community(tests.t7_cid('c_pub2')) ->> 'visibility', 'private', '更新 visibility');
select is(public.api_get_community(tests.t7_cid('c_pub2')) ->> 'max_members', '4', 'max_members 可等於現有人數');
select is(public.api_update_community(tests.t7_cid('c_pub2'), '{"name":"c_pub","visibility":"public"}') ->> 'visibility', 'public', '改回公開');
select tests.logout();

-- ============================================================
-- 10. 刪除社群（cascade）
-- ============================================================
-- 在 c_long 掛上各種子資料（postgres 身分建立）
insert into public.community_members (community_id, user_id, role) values (tests.t7_cid('c_long'), tests.pid('t_mem'), 'member');
insert into public.community_announcements (community_id, author_id, title, body) values (tests.t7_cid('c_long'), tests.pid('t_own'), 'zz_ann', 'b');
insert into public.community_messages (community_id, sender_id, body) values (tests.t7_cid('c_long'), tests.pid('t_own'), 'zz_msg');
insert into public.community_goals (community_id, title, created_by) values (tests.t7_cid('c_long'), 'zz_goal', tests.pid('t_own'));
insert into public.goal_items (goal_id, title) select g.id, 'zz_item' from public.community_goals g where g.community_id = tests.t7_cid('c_long');
insert into public.goal_item_completions (item_id, user_id) select i.id, tests.pid('t_mem') from public.goal_items i;
insert into public.events (community_id, host_id, title, event_type, start_at, end_at)
  values (tests.t7_cid('c_long'), tests.pid('t_own'), 'e_in_long', 'study', app.now_tpe() + interval '1 day', app.now_tpe() + interval '2 days');
insert into public.event_rsvps (event_id, user_id, status) select e.id, tests.pid('t_mem'), 'going' from public.events e where e.title = 'e_in_long';
insert into public.exchange_records (user_id, event_id, title, happened_at) select tests.pid('t_mem'), e.id, 'ex', app.now_tpe() from public.events e where e.title = 'e_in_long';
insert into public.community_join_requests (community_id, user_id, direction, message) values (tests.t7_cid('c_long'), tests.pid('t_u5'), 'request', '');

select set_config('t7.long', tests.t7_cid('c_long')::text, true);
select tests.login_as(tests.pid('t_adm'));
select is(tests.api_error(format('select public.api_delete_community(%s)', tests.t7_cid('c_pub'))), '403:not_owner', 'admin 不能刪除 → not_owner');
select tests.login_as(tests.pid('t_out'));
select is(tests.api_error(format('select public.api_delete_community(%s)', tests.t7_cid('c_long'))), '403:not_owner', '非成員刪除 → not_owner');
select is(tests.api_error('select public.api_delete_community(-1)'), '404:community_not_found', '刪除不存在 → 404（先於 not_owner）');
select tests.login_as(tests.pid('t_own'));
select is(tests.api_error(format('select public.api_delete_community(%s)', tests.t7_cid('c_long'))), 'ok', 'owner 可刪除');
select tests.logout();
select is((select count(*)::int from public.communities where name = 'c_long'), 0, '社群已刪除');
select is((select count(*)::int from public.community_members where community_id = current_setting('t7.long')::bigint), 0, 'cascade：成員');
select is((select count(*)::int from public.community_announcements where title = 'zz_ann'), 0, 'cascade：公告');
select is((select count(*)::int from public.community_messages where body = 'zz_msg'), 0, 'cascade：訊息');
select is((select count(*)::int from public.community_goals where title = 'zz_goal'), 0, 'cascade：目標');
select is((select count(*)::int from public.goal_items where title = 'zz_item'), 0, 'cascade：目標項目');
select is((select count(*)::int from public.goal_item_completions where user_id = tests.pid('t_mem')), 0, 'cascade：完成紀錄');
select is((select count(*)::int from public.events where title = 'e_in_long'), 0, 'cascade：活動');
select is((select count(*)::int from public.event_rsvps where user_id = tests.pid('t_mem')), 0, 'cascade：RSVP');
select is((select count(*)::int from public.community_join_requests where community_id = current_setting('t7.long')::bigint), 0, 'cascade：申請與邀請');
select is((select count(*)::int from public.exchange_records where title = 'ex'), 1, '交流紀錄保留');
select is((select event_id from public.exchange_records where title = 'ex'), null, '交流紀錄的 event_id 置空');

-- ============================================================
-- 11. 序列化與鎖：app.community_summary、for update、權限、rate limit
-- ============================================================
select is(app.community_summary(tests.pid('t_own'), -1), null, 'community_summary：不存在 → null');
select is(tests.keys(app.community_summary(tests.pid('t_own'), tests.t7_cid('c_pub'))),
  tests.sorted(array['id','name','avatar_url','category','excerpt','visibility','member_count','max_members','tags','member_preview','my_role','my_request_status','created_at']),
  'app.community_summary key 集合（給 T11）');
select is(app.community_summary(tests.pid('t_mem'), tests.t7_cid('c_pub')) ->> 'my_role', 'member', 'community_summary：my_role 依 viewer');
select is(app.community_summary(tests.pid('t_out'), tests.t7_cid('c_pub')) -> 'my_role', 'null'::jsonb, 'community_summary：非成員 my_role = null');

select ok(position('for update' in lower(pg_get_functiondef('public.api_join_community(bigint,jsonb)'::regprocedure))) > 0
      and position('for update' in lower(pg_get_functiondef('public.api_join_community(bigint,jsonb)'::regprocedure))) < position('count(' in lower(pg_get_functiondef('public.api_join_community(bigint,jsonb)'::regprocedure))),
  'api_join_community：先 for update 才計數');
select ok(position('for update' in lower(pg_get_functiondef('public.api_approve_join_request(bigint,bigint)'::regprocedure))) > 0
      and position('for update' in lower(pg_get_functiondef('public.api_approve_join_request(bigint,bigint)'::regprocedure))) < position('count(' in lower(pg_get_functiondef('public.api_approve_join_request(bigint,bigint)'::regprocedure))),
  'api_approve_join_request：先 for update 才計數');
select ok(position('for update' in lower(pg_get_functiondef('public.api_accept_community_invite(bigint)'::regprocedure))) > 0
      and position('for update' in lower(pg_get_functiondef('public.api_accept_community_invite(bigint)'::regprocedure))) < position('count(' in lower(pg_get_functiondef('public.api_accept_community_invite(bigint)'::regprocedure))),
  'api_accept_community_invite：先 for update 才計數');
select ok(position('for update' in lower(pg_get_functiondef('public.api_update_community(bigint,jsonb)'::regprocedure))) > 0
      and position('for update' in lower(pg_get_functiondef('public.api_update_community(bigint,jsonb)'::regprocedure))) < position('count(' in lower(pg_get_functiondef('public.api_update_community(bigint,jsonb)'::regprocedure))),
  'api_update_community：先 for update 才計 max_below_members');
select ok(position('for update' in lower(pg_get_functiondef('public.api_invite_member(bigint,jsonb)'::regprocedure))) > 0, 'api_invite_member：先 for update 社群');

-- 19 支 RPC 的權限與設定
select is(
  (select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any(array[
    'api_list_communities','api_get_recommended_communities','api_create_community','api_get_community','api_update_community',
    'api_delete_community','api_join_community','api_leave_community','api_list_members','api_update_member_role',
    'api_remove_member','api_list_join_requests','api_approve_join_request','api_reject_join_request','api_invite_member',
    'api_regenerate_invite_code','api_list_my_community_invites','api_accept_community_invite','api_decline_community_invite'])),
  19, '19 支 RPC 都存在');
select is(
  (select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any(array[
    'api_list_communities','api_get_recommended_communities','api_create_community','api_get_community','api_update_community',
    'api_delete_community','api_join_community','api_leave_community','api_list_members','api_update_member_role',
    'api_remove_member','api_list_join_requests','api_approve_join_request','api_reject_join_request','api_invite_member',
    'api_regenerate_invite_code','api_list_my_community_invites','api_accept_community_invite','api_decline_community_invite'])
    and p.prosecdef and 'search_path=""' = any(p.proconfig)
    and has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute')),
  19, '19 支 RPC：DEFINER、search_path=""、authenticated 可執行、anon 不可');
select is(
  (select count(*)::int from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = any(array[
    'community_summary','community_detail','member_json','join_request_json','new_invite_code','community_fields_check'])
    and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  0, 'app 的 community serializer／helper 不開放給 client');
select is(
  (select count(*)::int from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = any(array[
    'community_summary','community_detail','member_json','join_request_json','new_invite_code','community_fields_check'])
    and p.proconfig is not null and 'search_path=""' = any(p.proconfig)),
  6, 'app 的 community helper 都固定 search_path');

select tests.login_anon();
select ok(tests.api_error('select public.api_list_communities(''{}'')') like '42501:%', 'anon 不能呼叫 api_list_communities');
select ok(tests.api_error('select public.api_join_community(1, ''{}'')') like '42501:%', 'anon 不能呼叫 api_join_community');
select tests.logout();
select is(tests.api_error('select public.api_list_communities(''{}'')'), '401:unauthorized', '沒有 JWT → 401');
select tests.login_as(tests.pid('t_own'));
select ok(tests.api_error('select app.community_summary(1, 1)') like '42501:%', 'authenticated 不能直接呼叫 app.community_summary');
select ok(tests.api_error('select count(*) from public.communities') like '42501:%', 'authenticated 不能直接查 communities');
select ok(tests.api_error('select count(*) from public.community_join_requests') like '42501:%', 'authenticated 不能直接查 community_join_requests');
select tests.logout();

-- rate limit：api_create_community 10/日（驗證失敗不計次）
select tests.login_as(tests.pid('t_rl'));
select is(
  (select count(public.api_create_community(jsonb_build_object('name','rl_'||g,'category','course','description','d','max_members',5,'visibility','public','tags','[]'::jsonb)))::int from generate_series(1,10) g),
  10, '一天可建立 10 個社群');
select is(tests.api_error($$select public.api_create_community('{"name":"rl_x","category":"course","description":"d","max_members":5,"visibility":"public","tags":[]}')$$), '429:rate_limited', '第 11 個 → 429 rate_limited');
select is(tests.api_error($$select public.api_create_community('{"name":"","category":"course","description":"d","max_members":5,"visibility":"public","tags":[]}')$$), '422:validation_error', '驗證失敗仍先於 rate limit');
select tests.logout();

-- 邀請成員：封鎖（任一方向）→ 403 blocked；邀請有 rate limit（60/小時）；加入有 rate limit（30/小時）
select tests.create_user('t_blk');
select tests.create_user('t_inv2');
insert into public.blocks (blocker_id, blocked_id) values (tests.pid('t_blk'), tests.pid('t_own'));
select tests.login_as(tests.pid('t_own'));
select is(tests.api_error(format('select public.api_invite_member(%s, %L)', tests.t7_cid('c_rev'), jsonb_build_object('user_id', tests.pid('t_blk')))), '403:blocked', 'invite：對方封鎖了我 → 403 blocked');
select tests.logout();
delete from public.blocks where blocker_id = tests.pid('t_blk');
insert into public.blocks (blocker_id, blocked_id) values (tests.pid('t_own'), tests.pid('t_blk'));
select tests.login_as(tests.pid('t_own'));
select is(tests.api_error(format('select public.api_invite_member(%s, %L)', tests.t7_cid('c_rev'), jsonb_build_object('user_id', tests.pid('t_blk')))), '403:blocked', 'invite：我封鎖了對方 → 403 blocked');
select tests.logout();
insert into app.rate_events (profile_id, key) select tests.pid('t_own'), 'invite_member' from generate_series(1, 60);
select tests.login_as(tests.pid('t_own'));
select is(tests.api_error(format('select public.api_invite_member(%s, %L)', tests.t7_cid('c_rev'), jsonb_build_object('user_id', tests.pid('t_inv2')))), '429:rate_limited', 'invite：每小時 60 次，第 61 次 → 429');
select tests.logout();
insert into app.rate_events (profile_id, key) select tests.pid('t_inv2'), 'join_community' from generate_series(1, 30);
select tests.login_as(tests.pid('t_own'));
select ok(public.api_create_community('{"name":"c_rl_join","category":"course","description":"d","max_members":50,"visibility":"public","tags":[]}') is not null, '建立供 join rate limit 測試的公開社群');
select tests.logout();
select tests.login_as(tests.pid('t_inv2'));
select is(tests.api_error(format('select public.api_join_community(%s, ''{}'')', tests.t7_cid('c_rl_join'))), '429:rate_limited', 'join：每小時 30 次，第 31 次 → 429');
select tests.logout();

select * from finish();
rollback;
