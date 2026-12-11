-- 檢舉管理後台：app.admins、api_admin_list_reports、api_admin_resolve_report、api_admin_set_user_active、me_json.is_admin
begin;
select plan(68);

delete from app.dev_flags;
delete from app.admins;
delete from public.reports;

select tests.create_user('t_adm');
select tests.create_user('t_u1');
select tests.create_user('t_u2');
select tests.create_user('t_u3');
select tests.create_user('t_rep');

-- 只能用 SQL 手動新增管理員
insert into app.admins (auth_user_id) select p.auth_user_id from public.profiles p where p.username = 't_adm';

insert into public.reports (reporter_id, target_user_id, reason, detail) values
  (tests.pid('t_rep'), tests.pid('t_u1'), 'spam', 'r1'),
  (tests.pid('t_u2'),  tests.pid('t_u1'), 'harassment', 'r2'),
  (tests.pid('t_rep'), tests.pid('t_u2'), 'fake', 'r3'),
  (tests.pid('t_rep'), tests.pid('t_u3'), 'other', 'r4'),
  (tests.pid('t_rep'), tests.pid('t_adm'), 'other', 'r5');

create function tests.rid(p_detail text) returns bigint
language sql stable security definer set search_path = '' as $$ select id from public.reports where detail = p_detail $$;
create function tests.active(p_username text) returns boolean
language sql stable security definer set search_path = '' as $$ select is_active from public.profiles where username = p_username $$;
create function tests.rstatus(p_detail text) returns text
language sql stable security definer set search_path = '' as $$ select status from public.reports where detail = p_detail $$;
create function tests.admin_item(p_status text, p_detail text) returns jsonb
language sql stable set search_path = '' as $$
  select i from jsonb_array_elements(public.api_admin_list_reports(p_status, 1, 50) -> 'items') i
  where i ->> 'detail' = p_detail
$$;
create function tests.cand_names(p_user text) returns text[]
language plpgsql set search_path = '' as $$
begin
  perform tests.login_as(tests.pid(p_user));
  return (select coalesce(array_agg(i -> 'card' ->> 'username' order by i -> 'card' ->> 'username'), '{}'::text[])
          from jsonb_array_elements(public.api_match_candidates('{"purpose":"search"}') -> 'items') i);
end $$;
grant execute on function tests.rid(text), tests.active(text), tests.rstatus(text), tests.admin_item(text, text), tests.cand_names(text) to anon, authenticated;

-- ---------- 權限 ----------
select tests.login_anon();
select is(tests.api_error($$select public.api_admin_list_reports()$$), '42501:permission denied for function api_admin_list_reports', '匿名不能列出檢舉');
select is(tests.api_error($$select public.api_admin_resolve_report(1, 'dismiss', '')$$), '42501:permission denied for function api_admin_resolve_report', '匿名不能處理檢舉');
select is(tests.api_error($$select public.api_admin_set_user_active(1, true)$$), '42501:permission denied for function api_admin_set_user_active', '匿名不能改帳號狀態');
select tests.logout();

select tests.login_as(tests.pid('t_u1'));
select is(tests.api_error($$select public.api_admin_list_reports()$$), '403:forbidden', '非管理員 list → 403');
select is(tests.api_error($$select public.api_admin_resolve_report(1, 'dismiss', '')$$), '403:forbidden', '非管理員 resolve → 403');
select is(tests.api_error($$select public.api_admin_set_user_active(1, true)$$), '403:forbidden', '非管理員 set_user_active → 403');
select is(tests.api_error($$select app.is_admin()$$), '42501:permission denied for function is_admin', 'app.is_admin 不開放 authenticated');
select is(tests.api_error($$select * from app.admins$$), '42501:permission denied for table admins', 'app.admins 不能直接讀');
select is(public.api_fetch_me() -> 'is_admin', 'false'::jsonb, 'me.is_admin：一般使用者 false');
select tests.login_as(tests.pid('t_adm'));
select is(public.api_fetch_me() -> 'is_admin', 'true'::jsonb, 'me.is_admin：管理員 true');

-- ---------- 列表 ----------
select is((public.api_admin_list_reports() ->> 'total')::int, 5, '預設 open：total 5');
select is(tests.keys(public.api_admin_list_reports()), tests.sorted(array['items','total','page','page_size']), '分頁結構');
select is(tests.keys(tests.admin_item('open', 'r1')),
  tests.sorted(array['id','status','reason','detail','created_at','reporter','target','target_is_active','target_report_count','resolved_at','resolution_note']),
  '單筆欄位');
select is(tests.admin_item('open', 'r1') -> 'reporter' ->> 'username', 't_rep', 'reporter summary');
select is(tests.admin_item('open', 'r1') -> 'target' ->> 'username', 't_u1', 'target summary');
select is(tests.admin_item('open', 'r1') ->> 'reason', 'spam', 'reason');
select is(tests.admin_item('open', 'r1') ->> 'status', 'open', 'status');
select is(tests.admin_item('open', 'r1') -> 'target_is_active', 'true'::jsonb, 'target_is_active');
select is(tests.admin_item('open', 'r1') -> 'target_report_count', '2'::jsonb, '同一被檢舉者累計 2 筆');
select is(tests.admin_item('open', 'r4') -> 'target_report_count', '1'::jsonb, '累計 1 筆');
select is(tests.admin_item('open', 'r1') -> 'resolved_at', 'null'::jsonb, 'resolved_at null');
select is((public.api_admin_list_reports('open', 1, 2) -> 'items' -> 0 ->> 'id')::bigint, tests.rid('r5'), '新到舊：第一筆是最新的');
select is(jsonb_array_length(public.api_admin_list_reports('open', 1, 2) -> 'items'), 2, 'page_size=2 → 2 筆');
select is((public.api_admin_list_reports('open', 3, 2) -> 'items' -> 0 ->> 'id')::bigint, tests.rid('r1'), '第 3 頁是最舊的一筆');
select is((public.api_admin_list_reports('open', 9, 2) ->> 'total')::int, 5, '超出頁數：items 空、total 不變');
select is(jsonb_array_length(public.api_admin_list_reports('open', 9, 2) -> 'items'), 0, '超出頁數 items 空');
select is((public.api_admin_list_reports('open', 1, 999) ->> 'page_size')::int, 50, 'page_size 上限 50');
select is(tests.api_error($$select public.api_admin_list_reports('bogus')$$), '422:validation_error', '未知 status → 422');
select is((public.api_admin_list_reports('resolved') ->> 'total')::int, 0, '尚無已處理');

-- ---------- 處理 ----------
select is(tests.api_error($$select public.api_admin_resolve_report(tests.rid('r3'), 'delete', '')$$), '422:validation_error', '未知 action → 422');
select is(tests.api_error(format($$select public.api_admin_resolve_report(%s, 'dismiss', %L)$$, tests.rid('r3'), repeat('x', 501))), '422:validation_error', '備註超過 500 字 → 422');
select is(tests.api_error($$select public.api_admin_resolve_report(-1, 'dismiss', '')$$), '404:report_not_found', '找不到檢舉 → 404');
select is(public.api_admin_resolve_report(tests.rid('r3'), 'dismiss', '  查無違規  ') ->> 'status', 'dismissed', 'dismiss → dismissed');
select is(tests.admin_item('resolved', 'r3') ->> 'resolution_note', '查無違規', '備註已 trim 並儲存');
select ok(tests.admin_item('resolved', 'r3') ->> 'resolved_at' is not null, 'resolved_at 有值');
select ok(tests.active('t_u2'), 'dismiss 不停用被檢舉者');
select is(tests.api_error($$select public.api_admin_resolve_report(tests.rid('r3'), 'suspend', '')$$), '409:report_already_resolved', '已處理不能再處理');
select is((public.api_admin_list_reports('open') ->> 'total')::int, 4, 'open 剩 4');
select is((public.api_admin_list_reports('dismissed') ->> 'total')::int, 1, 'dismissed 1');

-- 停用前：t_u1 看得到、t_u2 的搜尋有 t_u1
select ok(tests.cand_names('t_u2') @> array['t_u1'], '停用前：t_u1 在 t_u2 的搜尋結果');
select tests.login_as(tests.pid('t_adm'));
select is(public.api_admin_resolve_report(tests.rid('r1'), 'suspend', 'spam') -> 'target_is_active', 'false'::jsonb, 'suspend → target_is_active false');
select is(tests.rstatus('r1'), 'actioned', 'suspend → actioned');
select ok(not tests.active('t_u1'), 'suspend → profiles.is_active=false');
select is(tests.rstatus('r2'), 'open', '同一對象的其他檢舉維持 open');
select is((public.api_admin_list_reports('resolved') ->> 'total')::int, 2, 'resolved = dismissed＋actioned');
select tests.login_as(tests.pid('t_u1'));
select is(tests.api_error($$select public.api_fetch_me()$$), '401:unauthorized', '被停用者呼叫 API → 401');
select is(tests.api_error($$select public.api_match_candidates('{"purpose":"search"}')$$), '401:unauthorized', '被停用者不能搜尋');
select ok(not (tests.cand_names('t_u2') @> array['t_u1']), '停用後：t_u1 不在 t_u2 的搜尋結果');
select tests.login_as(tests.pid('t_adm'));

-- ---------- 恢復／不能停用自己 ----------
select is(tests.api_error(format($$select public.api_admin_set_user_active(%s, false)$$, tests.pid('t_adm'))), '400:cannot_suspend_self', '不能停用自己');
select is(tests.api_error(format($$select public.api_admin_resolve_report(%s, 'suspend', '')$$, tests.rid('r5'))), '400:cannot_suspend_self', '不能經由檢舉停用自己');
select is(tests.rstatus('r5'), 'open', '失敗後檢舉維持 open');
select is(tests.api_error($$select public.api_admin_set_user_active(-1, true)$$), '404:user_not_found', '找不到使用者 → 404');
select is(tests.api_error(format($$select public.api_admin_set_user_active(%s, null)$$, tests.pid('t_u1'))), '422:validation_error', 'active=null → 422');
select lives_ok(format($$select public.api_admin_set_user_active(%s, true)$$, tests.pid('t_u1')), '恢復 t_u1');
select ok(tests.active('t_u1'), '恢復後 is_active=true');
select lives_ok(format($$select public.api_admin_set_user_active(%s, false)$$, tests.pid('t_u3')), '直接停用 t_u3');
select is(tests.admin_item('open', 'r4') -> 'target_is_active', 'false'::jsonb, '列表顯示被檢舉者已停用');
-- 不能停用其他管理員（恢復不受限）；已停用者的檢舉可標記為已處理（冪等）
select tests.logout();
select tests.create_user('t_adm2');
insert into app.admins (auth_user_id) select p.auth_user_id from public.profiles p where p.username = 't_adm2';
insert into public.reports (reporter_id, target_user_id, reason, detail) values (tests.pid('t_rep'), tests.pid('t_adm2'), 'other', 'r6');
select tests.login_as(tests.pid('t_adm'));
select is(tests.api_error(format($$select public.api_admin_set_user_active(%s, false)$$, tests.pid('t_adm2'))), '403:forbidden', '不能直接停用其他管理員');
select ok(tests.active('t_adm2'), '停用失敗後管理員仍啟用');
select is(tests.api_error(format($$select public.api_admin_resolve_report(%s, 'suspend', '')$$, tests.rid('r6'))), '403:forbidden', '不能經由檢舉停用其他管理員');
select is(tests.rstatus('r6'), 'open', '失敗後檢舉維持 open');
select ok(tests.active('t_adm2'), '經檢舉停用失敗後管理員仍啟用');
select lives_ok(format($$select public.api_admin_set_user_active(%s, true)$$, tests.pid('t_adm2')), '恢復管理員不受限');
select is(public.api_admin_resolve_report(tests.rid('r6'), 'dismiss', '') ->> 'status', 'dismissed', '管理員被檢舉仍可略過');
select is(public.api_admin_resolve_report(tests.rid('r4'), 'suspend', '') ->> 'status', 'actioned', '對已停用者 suspend → actioned（冪等）');
select ok(not tests.active('t_u3'), '已停用者維持停用');
select tests.login_as(tests.pid('t_u1'));
select is(public.api_fetch_me() ->> 'username', 't_u1', '恢復後可再呼叫 API');

-- 停用的管理員不能再用管理 API（require_me 先擋）
select tests.logout();
update public.profiles set is_active = false where username = 't_adm';
select tests.login_as(tests.pid('t_adm'));
select is(tests.api_error($$select public.api_admin_list_reports()$$), '401:unauthorized', '被停用的管理員 → 401');

select * from finish();
rollback;
