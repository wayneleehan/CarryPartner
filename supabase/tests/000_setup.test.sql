-- 測試共用 helper（只存在於本機測試資料庫；不在 migrations 內，不會進雲端）。
-- 這個檔案不 rollback：函式要留給其他測試檔使用。其他測試檔一律 begin; ... rollback;
-- 慣例：pg_prove 依檔名順序執行，所以 000_setup 一定在最前面。

create extension if not exists pgtap with schema extensions;

-- core_schema 把 postgres 的函式預設 PUBLIC execute 收回了；pgTAP 的函式要讓 anon／authenticated 也能呼叫。
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as fn from pg_proc p
    join pg_depend d on d.objid = p.oid and d.deptype = 'e'
    join pg_extension e on e.oid = d.refobjid and e.extname = 'pgtap'
  loop
    execute format('grant execute on function %s to public', r.fn);
  end loop;
end $$;

create schema if not exists tests;

-- 依 username 取 profile id（DEFINER：不論目前是哪個 role 都能呼叫）。
create or replace function tests.pid(p_username text) returns bigint
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p where p.username = p_username
$$;

-- 依 auth email 取 profile（不分大小寫）。需在建立帳號的「下一個」語句才看得到新資料。
create or replace function tests.by_email(p_email text) returns public.profiles
language sql stable security definer set search_path = '' as $$
  select p.* from public.profiles p join auth.users u on u.id = p.auth_user_id
  where lower(u.email) = lower(p_email)
$$;

-- 排序（C collation）後的 text[]；讓測試裡的期望陣列不必手動排序。
create or replace function tests.sorted(p text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(k order by k collate "C"), '{}'::text[]) from unnest(p) k
$$;

-- 排序後的頂層 key；不是 object 時回傳 null。
create or replace function tests.keys(p jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'object'
    then (select coalesce(array_agg(k order by k collate "C"), '{}'::text[]) from jsonb_object_keys(p) k)
  end
$$;

-- jsonb 陣列（TagRef[]）依序取出 name。
create or replace function tests.tag_names(p jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(e ->> 'name' order by o), '{}'::text[])
  from jsonb_array_elements(p) with ordinality t(e, o)
$$;

-- 以 postgres 身分建立一個 auth.users（觸發 guard 與 handle_new_user），回傳 profile id。
-- p_opts 支援：email、provider（預設 google）、no_username、nickname、avatar_url、confirmed（預設 true）、
--             seed_profile_id、school、department、grade、bio、is_active。
create or replace function tests.create_user(p_username text, p_opts jsonb default '{}'::jsonb)
returns bigint language plpgsql set search_path = '' as $$
declare
  v_uid uuid := gen_random_uuid();
  v_provider text := coalesce(p_opts ->> 'provider', 'google');
  v_email text := coalesce(p_opts ->> 'email', lower(p_username) || '@example.test');
  v_confirmed boolean := coalesce((p_opts ->> 'confirmed')::boolean, true);
  v_app jsonb;
  v_meta jsonb;
  v_id bigint;
begin
  reset role;
  v_app := jsonb_build_object('provider', v_provider, 'providers', jsonb_build_array(v_provider));
  -- username 由 raw_app_meta_data.username 指定（與 seed 相同）；no_username=true 時省略，改測隨機產生。
  if not coalesce((p_opts ->> 'no_username')::boolean, false) then
    v_app := v_app || jsonb_build_object('username', p_username);
  end if;
  if p_opts ? 'seed_profile_id' then
    v_app := v_app || jsonb_build_object('seed_profile_id', (p_opts ->> 'seed_profile_id')::bigint);
  end if;
  v_meta := jsonb_build_object('full_name', coalesce(p_opts ->> 'nickname', p_username));
  if p_opts ? 'avatar_url' then
    v_meta := v_meta || jsonb_build_object('avatar_url', p_opts ->> 'avatar_url');
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email, '',
    case when v_confirmed then now() end,
    v_app, v_meta, now(), now(), '', '', '', ''
  );

  select p.id into v_id from public.profiles p where p.auth_user_id = v_uid;
  if v_id is null then
    raise exception 'tests.create_user: no profile was created for %', p_username;
  end if;
  update public.profiles p set
    school = coalesce(p_opts ->> 'school', p.school),
    department = coalesce(p_opts ->> 'department', p.department),
    grade = coalesce(p_opts ->> 'grade', p.grade),
    bio = coalesce(p_opts ->> 'bio', p.bio),
    is_active = coalesce((p_opts ->> 'is_active')::boolean, p.is_active)
  where p.id = v_id;
  return v_id;
end $$;

-- 模擬 PostgREST：role=authenticated＋JWT claims。
create or replace function tests.login_as(p_profile_id bigint) returns void
language plpgsql set search_path = '' as $$
declare
  v_uid uuid;
  v_email text;
  v_provider text;
begin
  reset role;
  select u.id, u.email, u.raw_app_meta_data ->> 'provider'
    into v_uid, v_email, v_provider
  from public.profiles p join auth.users u on u.id = p.auth_user_id
  where p.id = p_profile_id;
  if v_uid is null then
    raise exception 'tests.login_as: unknown profile %', p_profile_id;
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', v_uid, 'email', v_email, 'role', 'authenticated', 'aud', 'authenticated',
    'app_metadata', jsonb_build_object('provider', v_provider))::text, true);
  perform set_config('request.jwt.claim.sub', v_uid::text, true);
  -- pgTAP 的暫存表在切換 role 後仍要能寫入
  begin
    grant all on all tables in schema pg_temp to authenticated, anon;
    grant all on all sequences in schema pg_temp to authenticated, anon;
  exception when others then null;
  end;
  perform set_config('role', 'authenticated', true);
end $$;

create or replace function tests.login_anon() returns void
language plpgsql set search_path = '' as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    grant all on all tables in schema pg_temp to authenticated, anon;
    grant all on all sequences in schema pg_temp to authenticated, anon;
  exception when others then null;
  end;
  perform set_config('role', 'anon', true);
end $$;

create or replace function tests.logout() returns void
language plpgsql set search_path = '' as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

-- 執行 p_sql，回傳 '<hint>:<message>'（例如 '409:invitation_pending'）；沒拋錯回 'ok'。
-- 非 app.fail 的錯誤回 '<sqlstate>:<message>'（例如 '42501:permission denied for ...'）。
-- 在子交易中執行，p_sql 的副作用在拋錯時會被還原。
create or replace function tests.api_error(p_sql text) returns text
language plpgsql set search_path = '' as $$
declare
  v_state text;
  v_msg text;
  v_hint text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  if v_state = 'P0001' and v_hint ~ '^[0-9]{3}$' then
    return v_hint || ':' || v_msg;
  end if;
  return v_state || ':' || v_msg;
end $$;

-- 本機 pgTAP 1.2.0 沒有 like(anyelement, text, text)（只有內建運算子函式 like(text,text)；matches 是正規表示式）。
create or replace function tests.like_ok(p_have text, p_pattern text, p_desc text) returns text
language sql set search_path = extensions, pg_catalog as $$ select ok(p_have like p_pattern, p_desc) $$;

grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;

select plan(1);
select ok(true, 'tests helpers installed');
select * from finish();
