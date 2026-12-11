-- 檢舉管理後台：管理員名單、檢舉處理狀態、三支管理員 RPC、me_json.is_admin。
--   * app.admins 只能用 SQL 手動新增（例如 insert into app.admins select id from auth.users where email = '...'），沒有任何 API 可寫入。
--   * 停用沿用既有 profiles.is_active：app.require_me() 對停用者回 401、探索／搜尋已排除停用者、realtime 與 storage 上傳靠 app.is_active_auth_user() 擋下；storage 列出／刪除靠 app.can_manage_own_images()（停用者不可，已刪帳號可清自己的圖片）。
--   * 新增的 app.* 函式一律 revoke all from public, anon, authenticated（authenticated 對 schema app 有 USAGE）。

-- ------------------------------------------------------------
-- 管理員名單
-- ------------------------------------------------------------
create table app.admins (
  auth_user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table app.admins enable row level security;
revoke all on app.admins from public, anon, authenticated;

-- ------------------------------------------------------------
-- reports：處理狀態與結案資訊
-- ------------------------------------------------------------
alter table public.reports drop constraint reports_status_check;
alter table public.reports add constraint reports_status_check check (status in ('open', 'dismissed', 'actioned'));
alter table public.reports
  add column resolved_at timestamp(0),
  add column resolved_by bigint references public.profiles (id) on delete set null,
  add column resolution_note text not null default '' check (char_length(resolution_note) <= 500);
create index reports_status_idx on public.reports (status, id desc);
create index reports_target_user_id_idx on public.reports (target_user_id);

-- ------------------------------------------------------------
-- helper
-- ------------------------------------------------------------
create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from app.admins a where a.auth_user_id = auth.uid())
$$;
revoke all on function app.is_admin() from public, anon, authenticated;

-- 先過 require_me（未登入／停用 401），再檢查管理員；非管理員 403 forbidden。回傳管理員的 profile id。
create or replace function app.require_admin() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
begin
  if not app.is_admin() then
    perform app.fail(403, 'forbidden', '需要管理員權限');
  end if;
  return v_me;
end $$;
revoke all on function app.require_admin() from public, anon, authenticated;

-- AdminReport DTO；不存在 → null。
create or replace function app.admin_report_json(p_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id,
    'status', r.status,
    'reason', r.reason,
    'detail', r.detail,
    'created_at', to_jsonb(r.created_at),
    'reporter', app.user_summary(r.reporter_id),
    'target', app.user_summary(r.target_user_id),
    'target_is_active', t.is_active,
    'target_report_count', (select count(*) from public.reports x where x.target_user_id = r.target_user_id),
    'resolved_at', to_jsonb(r.resolved_at),
    'resolution_note', r.resolution_note)
  from public.reports r
  join public.profiles t on t.id = r.target_user_id
  where r.id = p_id
$$;
revoke all on function app.admin_report_json(bigint) from public, anon, authenticated;

-- Me 加上 is_admin；其餘欄位與 20261211000110 相同。
create or replace function app.me_json(p_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select app.user_summary(p.id) || jsonb_build_object(
    'email', coalesce(u.email, ''),
    'bio', p.bio,
    'collab_modes', to_jsonb(p.collab_modes),
    'time_slots', to_jsonb(p.time_slots),
    'created_at', to_jsonb(p.created_at),
    'profile_completed', app.profile_completed(p.id),
    'is_admin', exists (select 1 from app.admins a where a.auth_user_id = p.auth_user_id))
  from public.profiles p
  join auth.users u on u.id = p.auth_user_id
  where p.id = p_id
$$;

-- ------------------------------------------------------------
-- API
-- ------------------------------------------------------------
-- p_status：open｜dismissed｜actioned｜resolved（= dismissed＋actioned）。新到舊（id 遞減）。
create or replace function public.api_admin_list_reports(
  p_status text default 'open', p_page int default 1, p_size int default 20
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_admin();
  v_args record;
  v_statuses text[];
  v_total bigint;
  v_items jsonb;
begin
  v_statuses := case p_status
    when 'open' then array['open']
    when 'dismissed' then array['dismissed']
    when 'actioned' then array['actioned']
    when 'resolved' then array['dismissed', 'actioned']
  end;
  if v_statuses is null then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  select * into v_args from app.page_args(jsonb_build_object('page', p_page, 'page_size', p_size));
  select count(*) into v_total from public.reports r where r.status = any (v_statuses);
  select coalesce(jsonb_agg(app.admin_report_json(x.id) order by x.id desc), '[]'::jsonb) into v_items
  from (
    select r.id from public.reports r
    where r.status = any (v_statuses)
    order by r.id desc
    limit v_args.page_size offset (v_args.page - 1) * v_args.page_size
  ) x;
  return app.page_json(v_items, v_total, v_args.page, v_args.page_size);
end $$;

-- p_action：dismiss（略過）｜suspend（停用被檢舉者並標記已處理；被檢舉者已停用也可，視為冪等）。不可停用管理員。只能處理 open 的檢舉。
create or replace function public.api_admin_resolve_report(
  p_report_id bigint, p_action text, p_note text default ''
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_admin();
  v_note text := app.strip_text(p_note);
  v_status text;
  v_target bigint;
begin
  if p_action is null or p_action not in ('dismiss', 'suspend') or char_length(v_note) > 500 then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  select r.status, r.target_user_id into v_status, v_target
  from public.reports r where r.id = p_report_id for update;
  if not found then
    perform app.fail(404, 'report_not_found', '找不到這筆檢舉');
  end if;
  if v_status <> 'open' then
    perform app.fail(409, 'report_already_resolved', '這筆檢舉已處理');
  end if;
  if p_action = 'suspend' then
    if v_target = v_me then
      perform app.fail(400, 'cannot_suspend_self', '不能停用自己');
    end if;
    if exists (select 1 from app.admins a join public.profiles p on p.auth_user_id = a.auth_user_id where p.id = v_target) then
      perform app.fail(403, 'forbidden', '不能停用管理員');
    end if;
    -- 對已停用者冪等：仍把檢舉標記為 actioned
    update public.profiles p set is_active = false where p.id = v_target;
  end if;
  update public.reports r
  set status = case p_action when 'dismiss' then 'dismissed' else 'actioned' end,
      resolved_at = app.now_tpe(), resolved_by = v_me, resolution_note = v_note
  where r.id = p_report_id;
  return app.admin_report_json(p_report_id);
end $$;

-- 停用／恢復帳號（恢復用；停用也可從這裡直接做）。不可停用自己或其他管理員（恢復不受限）。
create or replace function public.api_admin_set_user_active(p_user_id bigint, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_admin();
begin
  if p_active is null then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if p_user_id = v_me and not p_active then
    perform app.fail(400, 'cannot_suspend_self', '不能停用自己');
  end if;
  if not p_active
     and exists (select 1 from app.admins a join public.profiles p on p.auth_user_id = a.auth_user_id where p.id = p_user_id) then
    perform app.fail(403, 'forbidden', '不能停用管理員');
  end if;
  update public.profiles p set is_active = p_active where p.id = p_user_id;
  if not found then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;
end $$;

revoke all on function public.api_admin_list_reports(text, int, int) from public, anon;
grant execute on function public.api_admin_list_reports(text, int, int) to authenticated;
revoke all on function public.api_admin_resolve_report(bigint, text, text) from public, anon;
grant execute on function public.api_admin_resolve_report(bigint, text, text) to authenticated;
revoke all on function public.api_admin_set_user_active(bigint, boolean) from public, anon;
grant execute on function public.api_admin_set_user_active(bigint, boolean) to authenticated;
