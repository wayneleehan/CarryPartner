-- T9 events_calendar：活動、RSVP、行事曆、交流紀錄、計數（15 支 public.api_*）。
-- 行為依據：mock/handlers/{events,calendar}.ts、mock/logic/events.ts、mock/serializers/content.ts。
--   * 主辦人一律計入 going（即使沒有 rsvp 列）；RSVP 檢查順序：404 → rsvp_closed → event_full → host_must_attend。
--   * 衝突（checkConflicts／RsvpOut.conflicts／CalendarEntryOut.conflicts）不在 SQL 計算：client 以
--     api_calendar_window 取得自己的行程後套用 findConflicts（plan §1.4）。
--   * 與 mock 的刻意差異（皆為收緊）：行事曆與交流紀錄不顯示「我已看不到」的活動
--     （例如被移出私密社群後），避免洩漏私密社群活動標題。
-- 每支 app.* 函式自行 revoke（default privileges 不會替 app schema 收回 PUBLIC 的 execute）。

-- ------------------------------------------------------------
-- 輸入解析與規則
-- ------------------------------------------------------------
-- body 內的 DateTimeStr（'YYYY-MM-DDTHH:MM[:SS]'）；缺漏或 json null：p_required → 422 validation_error，否則回 null。
create or replace function app.event_body_ts(p jsonb, p_key text, p_required boolean) returns timestamp
language plpgsql set search_path = '' as $$
declare
  v jsonb := p -> p_key;
  v_text text;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    if p_required then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    return null;
  end if;
  v_text := case when jsonb_typeof(v) = 'string' then v #>> '{}' end;
  if v_text is null or v_text !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  begin
    return v_text::timestamp(0);
  exception when others then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end;
  return null;
end $$;

-- RSVP 檢查（mock logic/events.ts rsvpError）。p_new 為 null 代表取消報名。
create or replace function app.rsvp_check(p_open boolean, p_full boolean, p_current text, p_new text, p_is_host boolean)
returns void language plpgsql set search_path = '' as $$
begin
  if not coalesce(p_open, false) then
    perform app.fail(409, 'rsvp_closed', '報名已截止');
  end if;
  if p_new = 'going' and coalesce(p_full, false) and p_current is distinct from 'going' then
    perform app.fail(409, 'event_full', '活動已額滿');
  end if;
  if coalesce(p_is_host, false) and p_new is distinct from 'going' then
    perform app.fail(400, 'host_must_attend', '主辦人必須參加活動');
  end if;
end $$;

-- ------------------------------------------------------------
-- 活動衍生欄位與 serializer
-- ------------------------------------------------------------
-- going 的人：主辦人永遠排第一（除非他有非 going 的列），其餘依 updated_at、user_id 舊→新。
create or replace function app.event_going_ids(p_eid bigint) returns bigint[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(s.uid order by s.ord, s.ts, s.uid), '{}'::bigint[])
  from (
    select e.host_id as uid, 0 as ord, null::timestamp as ts
      from public.events e
     where e.id = p_eid
       and not exists (select 1 from public.event_rsvps r
                        where r.event_id = e.id and r.user_id = e.host_id and r.status <> 'going')
    union all
    select r.user_id, 1, r.updated_at
      from public.event_rsvps r join public.events e on e.id = r.event_id
     where r.event_id = p_eid and r.status = 'going' and r.user_id <> e.host_id
  ) s
$$;

create or replace function app.event_maybe_ids(p_eid bigint) returns bigint[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(r.user_id order by r.updated_at, r.user_id), '{}'::bigint[])
  from public.event_rsvps r
  where r.event_id = p_eid and r.status = 'maybe'
$$;

-- 我的 RSVP；主辦人沒有 rsvp 列時視為 going。
create or replace function app.event_my_rsvp(p_eid bigint, p_uid bigint) returns text
language sql stable set search_path = '' as $$
  select coalesce(
    (select r.status from public.event_rsvps r where r.event_id = p_eid and r.user_id = p_uid),
    (select 'going' from public.events e where e.id = p_eid and e.host_id = p_uid))
$$;

-- 主辦人，或該活動所屬社群的 owner／admin。
create or replace function app.event_can_edit(p_eid bigint, p_uid bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.events e
    where e.id = p_eid
      and (e.host_id = p_uid or (e.community_id is not null and app.is_community_admin(e.community_id, p_uid))))
$$;

-- status=active 且 now < start_at 且（deadline 為 null 或 now ≤ deadline）。
create or replace function app.event_rsvp_open(p_status text, p_start timestamp, p_deadline timestamp) returns boolean
language sql stable set search_path = '' as $$
  select p_status = 'active' and app.now_tpe() < p_start and (p_deadline is null or app.now_tpe() <= p_deadline)
$$;

-- EventSummary（20 個 key）。活動不存在 → null。
create or replace function app.event_summary(p_viewer bigint, p_eid bigint) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  e public.events;
  v_going bigint[];
  v_n int;
begin
  select * into e from public.events x where x.id = p_eid;
  if not found then
    return null;
  end if;
  v_going := app.event_going_ids(p_eid);
  v_n := cardinality(v_going);
  return jsonb_build_object(
    'id', e.id,
    'title', e.title,
    'event_type', e.event_type,
    'start_at', e.start_at,
    'end_at', e.end_at,
    'location', e.location,
    'online_url', e.online_url,
    'cover_url', e.cover_url,
    'capacity', e.capacity,
    'going_count', v_n,
    'remaining', case when e.capacity is null then null else e.capacity - v_n end,
    'is_full', e.capacity is not null and v_n >= e.capacity,
    'rsvp_deadline', e.rsvp_deadline,
    'rsvp_open', app.event_rsvp_open(e.status, e.start_at, e.rsvp_deadline),
    'status', e.status,
    'host', app.user_summary(e.host_id),
    'community', (select jsonb_build_object('id', c.id, 'name', c.name) from public.communities c where c.id = e.community_id),
    'tags', app.tag_refs(array(select et.tag_id from public.event_tags et where et.event_id = e.id)),
    'going_preview', (select coalesce(jsonb_agg(app.user_summary(t.u) order by t.o), '[]'::jsonb)
                        from unnest(v_going[1:5]) with ordinality t(u, o)),
    'my_rsvp', app.event_my_rsvp(e.id, p_viewer));
end $$;

-- EventDetail（24 個 key）。
create or replace function app.event_detail(p_viewer bigint, p_eid bigint) returns jsonb
language sql stable set search_path = '' as $$
  select app.event_summary(p_viewer, e.id) || jsonb_build_object(
    'description', e.description,
    'attendees_going', (select coalesce(jsonb_agg(app.user_summary(t.u) order by t.o), '[]'::jsonb)
                          from unnest(app.event_going_ids(e.id)) with ordinality t(u, o)),
    'attendees_maybe', (select coalesce(jsonb_agg(app.user_summary(t.u) order by t.o), '[]'::jsonb)
                          from unnest(app.event_maybe_ids(e.id)) with ordinality t(u, o)),
    'can_edit', app.event_can_edit(e.id, p_viewer))
  from public.events e
  where e.id = p_eid
$$;

-- CalendarItem（15 個 key）：活動。
create or replace function app.calendar_item_event(p_viewer bigint, p_eid bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'source', 'event',
    'id', e.id,
    'title', e.title,
    'start_at', e.start_at,
    'end_at', e.end_at,
    'location', e.location,
    'online_url', e.online_url,
    'community', (select jsonb_build_object('id', c.id, 'name', c.name) from public.communities c where c.id = e.community_id),
    'event_type', e.event_type,
    'kind', null::text,
    'rsvp_status', app.event_my_rsvp(e.id, p_viewer),
    'is_host', e.host_id = p_viewer,
    'tags', app.tag_refs(array(select et.tag_id from public.event_tags et where et.event_id = e.id)),
    'partner', null::jsonb,
    'note', '')
  from public.events e
  where e.id = p_eid
$$;

-- CalendarItem：自訂行程。
create or replace function app.calendar_item_entry(p_cid bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'source', 'entry',
    'id', c.id,
    'title', c.title,
    'start_at', c.start_at,
    'end_at', c.end_at,
    'location', c.location,
    'online_url', '',
    'community', null::jsonb,
    'event_type', null::text,
    'kind', c.kind,
    'rsvp_status', null::text,
    'is_host', false,
    'tags', '[]'::jsonb,
    'partner', case when c.partner_id is null then null else app.user_summary(c.partner_id) end,
    'note', c.note)
  from public.calendar_entries c
  where c.id = p_cid
$$;

-- ExchangeRecord（7 個 key）。partner：我記錄的→partner；別人記錄我→記錄者。
-- event 只在檢視者看得到該活動時才附上（避免 partner 取得私密社群活動標題）。
create or replace function app.exchange_record_json(p_viewer bigint, p_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', x.id,
    'title', x.title,
    'happened_at', x.happened_at,
    'note', x.note,
    'partner', app.user_summary(case when x.user_id = p_viewer then x.partner_id else x.user_id end),
    'event', case when x.event_id is not null and app.can_view_event(x.event_id, p_viewer)
                  then (select jsonb_build_object('id', e.id, 'title', e.title) from public.events e where e.id = x.event_id) end,
    'recorded_by_me', x.user_id = p_viewer)
  from public.exchange_records x
  where x.id = p_id
$$;

-- ------------------------------------------------------------
-- 活動 RPC
-- ------------------------------------------------------------
create or replace function public.api_list_events(p_query jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_q jsonb := case when jsonb_typeof(p_query) = 'object' then p_query else '{}'::jsonb end;
  v_page int;
  v_size int;
  v_scope text := coalesce(v_q ->> 'scope', 'upcoming');
  v_text text := lower(app.strip_text(v_q ->> 'q'));
  v_mine text := v_q ->> 'mine';
  v_type text := v_q ->> 'event_type';
  v_cid bigint := nullif(v_q ->> 'community_id', '')::bigint;
  v_incl boolean := coalesce((v_q ->> 'include_cancelled')::boolean, false);
  v_now timestamp := app.now_tpe();
  v_ids bigint[];
  v_total bigint;
  v_items jsonb;
begin
  select a.page, a.page_size into v_page, v_size from app.page_args(v_q) a;

  select coalesce(array_agg(e.id order by
           case when v_scope = 'upcoming' then extract(epoch from e.start_at) else -extract(epoch from e.start_at) end,
           e.id), '{}'::bigint[])
    into v_ids
  from public.events e
  where app.can_view_event(e.id, v_me)
    and (v_incl or e.status = 'active')
    and (v_cid is null or e.community_id = v_cid)
    and case v_scope
          when 'upcoming' then e.end_at >= v_now
          when 'past' then e.end_at < v_now
          else true end
    and (v_type is null or e.event_type = v_type)
    and (v_text = '' or position(v_text in lower(e.title)) > 0 or position(v_text in lower(e.description)) > 0)
    and case v_mine
          when 'hosting' then e.host_id = v_me
          when 'attending' then e.host_id <> v_me and exists (
            select 1 from public.event_rsvps r
             where r.event_id = e.id and r.user_id = v_me and r.status in ('going', 'maybe'))
          else true end;

  v_total := cardinality(v_ids);
  v_ids := v_ids[((v_page - 1) * v_size + 1):(v_page * v_size)];
  select coalesce(jsonb_agg(app.event_summary(v_me, t.id) order by t.o), '[]'::jsonb)
    into v_items
  from unnest(v_ids) with ordinality t(id, o);
  return app.page_json(v_items, v_total, v_page, v_size);
end $$;

create or replace function public.api_get_event(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  if not app.can_view_event(p_id, v_me) then
    perform app.fail(404, 'event_not_found', '找不到活動');
  end if;
  return app.event_detail(v_me, p_id);
end $$;

create or replace function public.api_create_event(p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_cid bigint;
  v_title text;
  v_desc text;
  v_type text;
  v_start timestamp;
  v_end timestamp;
  v_loc text;
  v_url text;
  v_cover text;
  v_cap int;
  v_dl timestamp;
  v_tags bigint[];
  v_id bigint;
begin
  if jsonb_typeof(p_body) is distinct from 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if p_body ? 'community_id' and jsonb_typeof(p_body -> 'community_id') <> 'null' then
    v_cid := (p_body ->> 'community_id')::bigint;
    if not app.is_member(v_cid, v_me) then
      perform app.fail(403, 'not_member', '僅限社群成員');
    end if;
  end if;

  v_title := app.req_text(p_body, 'title', 100);
  v_desc := app.req_text(p_body, 'description', 5000, true);
  v_type := p_body ->> 'event_type';
  if v_type is null or v_type not in ('study', 'language', 'sport', 'interest', 'project', 'other') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if p_body ? 'capacity' and jsonb_typeof(p_body -> 'capacity') <> 'null' then
    v_cap := (p_body ->> 'capacity')::int;
    if v_cap < 1 or v_cap > 500 then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;
  v_loc := app.req_text(p_body, 'location', 200, true);
  v_url := app.req_text(p_body, 'online_url', 500, true);
  if v_url <> '' and v_url !~* '^https?://' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if p_body ? 'cover_url' and jsonb_typeof(p_body -> 'cover_url') <> 'null' then
    v_cover := app.req_text(p_body, 'cover_url', 500, true);
    perform app.check_image_url(v_cover);
  end if;
  v_start := app.event_body_ts(p_body, 'start_at', true);
  v_end := app.event_body_ts(p_body, 'end_at', true);
  v_dl := app.event_body_ts(p_body, 'rsvp_deadline', false);

  if v_end <= v_start then
    perform app.fail(422, 'invalid_time_range', '結束時間必須晚於開始時間');
  end if;
  if v_loc = '' and v_url = '' then
    perform app.fail(422, 'location_required', '請填寫地點或線上連結');
  end if;
  if v_dl is not null and v_dl > v_start then
    perform app.fail(422, 'invalid_deadline', '報名截止時間不能晚於活動開始時間');
  end if;
  -- 所有驗證（含標籤）通過後才開始寫入。
  v_tags := app.resolve_tag_inputs(p_body -> 'tags', array['course', 'skill', 'sport', 'language', 'interest'], v_me);
  perform app.rate_limit(v_me, 'create_event', 10, interval '1 day');

  insert into public.events (community_id, host_id, title, description, event_type, start_at, end_at,
                             location, online_url, cover_url, capacity, rsvp_deadline)
  values (v_cid, v_me, v_title, v_desc, v_type, v_start, v_end, v_loc, v_url, v_cover, v_cap, v_dl)
  returning id into v_id;
  insert into public.event_tags (event_id, tag_id) select v_id, t from unnest(v_tags) t;
  -- 主辦人自動報名（going）：寫入 rsvp 列。
  insert into public.event_rsvps (event_id, user_id, status) values (v_id, v_me, 'going');
  return app.event_detail(v_me, v_id);
end $$;

create or replace function public.api_update_event(p_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  e public.events;
  v_title text;
  v_desc text;
  v_type text;
  v_cap int;
  v_loc text;
  v_url text;
  v_cover text;
  v_start timestamp;
  v_end timestamp;
  v_dl timestamp;
  v_tags bigint[];
  v_set_tags boolean := false;
begin
  if jsonb_typeof(p_body) is distinct from 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if not app.can_view_event(p_id, v_me) then
    perform app.fail(404, 'event_not_found', '找不到活動');
  end if;
  -- 鎖住活動列：capacity_below_going 的計數與 RSVP 互斥。
  select * into e from public.events x where x.id = p_id for update;
  if not found then
    perform app.fail(404, 'event_not_found', '找不到活動');
  end if;
  if not app.event_can_edit(p_id, v_me) then
    perform app.fail(403, 'cannot_edit_event', '只有主辦人或社群管理員可以編輯活動');
  end if;

  v_title := case when p_body ? 'title' then app.req_text(p_body, 'title', 100) else e.title end;
  v_desc := case when jsonb_typeof(p_body -> 'description') = 'string'
                 then app.req_text(p_body, 'description', 5000, true) else e.description end;
  v_type := coalesce(p_body ->> 'event_type', e.event_type);
  if v_type not in ('study', 'language', 'sport', 'interest', 'project', 'other') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_cap := e.capacity;
  if p_body ? 'capacity' then
    v_cap := case when jsonb_typeof(p_body -> 'capacity') = 'null' then null else (p_body ->> 'capacity')::int end;
    if v_cap is not null and (v_cap < 1 or v_cap > 500) then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
  end if;
  if v_cap is not null and v_cap < cardinality(app.event_going_ids(p_id)) then
    perform app.fail(409, 'capacity_below_going', '名額不能少於目前報名人數');
  end if;
  v_loc := case when jsonb_typeof(p_body -> 'location') = 'string'
                then app.req_text(p_body, 'location', 200, true) else e.location end;
  v_url := case when jsonb_typeof(p_body -> 'online_url') = 'string'
                then app.req_text(p_body, 'online_url', 500, true) else e.online_url end;
  if v_url <> '' and v_url !~* '^https?://' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_cover := e.cover_url;
  if p_body ? 'cover_url' then
    v_cover := case when jsonb_typeof(p_body -> 'cover_url') = 'null' then null
                    else app.req_text(p_body, 'cover_url', 500, true) end;
    perform app.check_image_url(v_cover);
  end if;
  v_start := coalesce(app.event_body_ts(p_body, 'start_at', false), e.start_at);
  v_end := coalesce(app.event_body_ts(p_body, 'end_at', false), e.end_at);
  v_dl := case when p_body ? 'rsvp_deadline' then app.event_body_ts(p_body, 'rsvp_deadline', false) else e.rsvp_deadline end;

  if v_end <= v_start then
    perform app.fail(422, 'invalid_time_range', '結束時間必須晚於開始時間');
  end if;
  if v_loc = '' and v_url = '' then
    perform app.fail(422, 'location_required', '請填寫地點或線上連結');
  end if;
  if v_dl is not null and v_dl > v_start then
    perform app.fail(422, 'invalid_deadline', '報名截止時間不能晚於活動開始時間');
  end if;
  -- 標籤驗證也在任何列變動前完成。
  if p_body ? 'tags' and jsonb_typeof(p_body -> 'tags') <> 'null' then
    v_tags := app.resolve_tag_inputs(p_body -> 'tags', array['course', 'skill', 'sport', 'language', 'interest'], v_me);
    v_set_tags := true;
  end if;

  update public.events x set
    title = v_title, description = v_desc, event_type = v_type, start_at = v_start, end_at = v_end,
    location = v_loc, online_url = v_url, cover_url = v_cover, capacity = v_cap, rsvp_deadline = v_dl
  where x.id = p_id;
  if v_set_tags then
    delete from public.event_tags et where et.event_id = p_id;
    insert into public.event_tags (event_id, tag_id) select p_id, t from unnest(v_tags) t;
  end if;
  return app.event_detail(v_me, p_id);
end $$;

create or replace function public.api_cancel_event(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_status text;
begin
  if not app.can_view_event(p_id, v_me) then
    perform app.fail(404, 'event_not_found', '找不到活動');
  end if;
  select x.status into v_status from public.events x where x.id = p_id for update;
  if not app.event_can_edit(p_id, v_me) then
    perform app.fail(403, 'cannot_edit_event', '只有主辦人或社群管理員可以編輯活動');
  end if;
  if v_status = 'cancelled' then
    perform app.fail(409, 'already_cancelled', '活動已取消');
  end if;
  update public.events x set status = 'cancelled' where x.id = p_id;
  return app.event_detail(v_me, p_id);
end $$;

-- 回傳 EventDetail；conflicts 由 client 以行事曆視窗計算。
create or replace function public.api_rsvp_event(p_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_status text := p_body ->> 'status';
  e public.events;
begin
  if jsonb_typeof(p_body) is distinct from 'object' or v_status is null
     or v_status not in ('going', 'maybe', 'not_going') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  if not app.can_view_event(p_id, v_me) then
    perform app.fail(404, 'event_not_found', '找不到活動');
  end if;
  -- 先鎖活動列再計數：同一活動的 RSVP 序列化，人數不會超過上限。
  select * into e from public.events x where x.id = p_id for update;
  if not found then
    perform app.fail(404, 'event_not_found', '找不到活動');
  end if;
  perform app.rsvp_check(
    app.event_rsvp_open(e.status, e.start_at, e.rsvp_deadline),
    e.capacity is not null and cardinality(app.event_going_ids(p_id)) >= e.capacity,
    app.event_my_rsvp(p_id, v_me),
    v_status,
    e.host_id = v_me);

  insert into public.event_rsvps (event_id, user_id, status, updated_at)
  values (p_id, v_me, v_status, app.now_tpe())
  on conflict (event_id, user_id) do update set status = excluded.status, updated_at = excluded.updated_at;
  return app.event_detail(v_me, p_id);
end $$;

create or replace function public.api_cancel_rsvp(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  e public.events;
begin
  if not app.can_view_event(p_id, v_me) then
    perform app.fail(404, 'event_not_found', '找不到活動');
  end if;
  select * into e from public.events x where x.id = p_id for update;
  if not found then
    perform app.fail(404, 'event_not_found', '找不到活動');
  end if;
  perform app.rsvp_check(
    app.event_rsvp_open(e.status, e.start_at, e.rsvp_deadline), false, app.event_my_rsvp(p_id, v_me), null, e.host_id = v_me);
  delete from public.event_rsvps r where r.event_id = p_id and r.user_id = v_me;
end $$;

-- ------------------------------------------------------------
-- 行事曆 RPC
-- ------------------------------------------------------------
-- 我主辦或 RSVP going／maybe 的 active 活動（且我看得到），加上我的 entries；依 start_at 遞增。
-- 範圍：start_at 在 [p_start, p_end]，或橫跨範圍（start_at < p_end 且 end_at > p_start）。
create or replace function public.api_calendar_window(p_start timestamp, p_end timestamp) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  if p_start is null or p_end is null then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  return coalesce((
    select jsonb_agg(x.item order by x.start_at, x.ord, x.id)
    from (
      select e.start_at, 0 as ord, e.id, app.calendar_item_event(v_me, e.id) as item
        from public.events e
       where e.status = 'active'
         and (e.host_id = v_me or exists (
               select 1 from public.event_rsvps r
                where r.event_id = e.id and r.user_id = v_me and r.status in ('going', 'maybe')))
         and app.can_view_event(e.id, v_me)
         and ((e.start_at between p_start and p_end) or (e.start_at < p_end and e.end_at > p_start))
      union all
      select c.start_at, 1, c.id, app.calendar_item_entry(c.id)
        from public.calendar_entries c
       where c.user_id = v_me
         and ((c.start_at between p_start and p_end) or (c.start_at < p_end and c.end_at > p_start))
    ) x
  ), '[]'::jsonb);
end $$;

create or replace function public.api_create_calendar_entry(p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_title text;
  v_kind text;
  v_start timestamp;
  v_end timestamp;
  v_loc text;
  v_note text;
  v_partner bigint;
  v_id bigint;
begin
  if jsonb_typeof(p_body) is distinct from 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_title := app.req_text(p_body, 'title', 100);
  v_kind := p_body ->> 'kind';
  if v_kind is null or v_kind not in ('study', 'exchange', 'other') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_start := app.event_body_ts(p_body, 'start_at', true);
  v_end := app.event_body_ts(p_body, 'end_at', true);
  v_loc := app.req_text(p_body, 'location', 200, true);
  v_note := app.req_text(p_body, 'note', 2000, true);
  if v_end <= v_start then
    perform app.fail(422, 'invalid_time_range', '結束時間必須晚於開始時間');
  end if;
  if p_body ? 'partner_id' and jsonb_typeof(p_body -> 'partner_id') <> 'null' then
    v_partner := (p_body ->> 'partner_id')::bigint;
    if not app.is_connected(v_me, v_partner) then
      perform app.fail(403, 'not_connected', '建立連結後才能安排交流');
    end if;
  end if;
  perform app.rate_limit(v_me, 'create_calendar_entry', 120, interval '1 hour');
  if (select count(*) from public.calendar_entries c where c.user_id = v_me) >= 1000 then
    perform app.fail(409, 'too_many_entries', '行程數量已達上限（1000 筆），請先刪除舊行程');
  end if;
  insert into public.calendar_entries (user_id, title, kind, start_at, end_at, location, note, partner_id)
  values (v_me, v_title, v_kind, v_start, v_end, v_loc, v_note, v_partner)
  returning id into v_id;
  return app.calendar_item_entry(v_id);
end $$;

create or replace function public.api_update_calendar_entry(p_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  c public.calendar_entries;
  v_title text;
  v_kind text;
  v_start timestamp;
  v_end timestamp;
  v_loc text;
  v_note text;
  v_partner bigint;
begin
  if jsonb_typeof(p_body) is distinct from 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  select * into c from public.calendar_entries x where x.id = p_id and x.user_id = v_me for update;
  if not found then
    perform app.fail(404, 'not_found', '找不到行程');
  end if;
  v_title := case when p_body ? 'title' then app.req_text(p_body, 'title', 100) else c.title end;
  v_kind := coalesce(p_body ->> 'kind', c.kind);
  if v_kind not in ('study', 'exchange', 'other') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_start := coalesce(app.event_body_ts(p_body, 'start_at', false), c.start_at);
  v_end := coalesce(app.event_body_ts(p_body, 'end_at', false), c.end_at);
  v_loc := case when jsonb_typeof(p_body -> 'location') = 'string'
                then app.req_text(p_body, 'location', 200, true) else c.location end;
  v_note := case when jsonb_typeof(p_body -> 'note') = 'string'
                 then app.req_text(p_body, 'note', 2000, true) else c.note end;
  if v_end <= v_start then
    perform app.fail(422, 'invalid_time_range', '結束時間必須晚於開始時間');
  end if;
  v_partner := c.partner_id;
  if p_body ? 'partner_id' then
    if jsonb_typeof(p_body -> 'partner_id') = 'null' then
      v_partner := null;
    else
      v_partner := (p_body ->> 'partner_id')::bigint;
      if not app.is_connected(v_me, v_partner) then
        perform app.fail(403, 'not_connected', '建立連結後才能安排交流');
      end if;
    end if;
  end if;
  update public.calendar_entries x set
    title = v_title, kind = v_kind, start_at = v_start, end_at = v_end,
    location = v_loc, note = v_note, partner_id = v_partner
  where x.id = p_id;
  return app.calendar_item_entry(p_id);
end $$;

create or replace function public.api_delete_calendar_entry(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_deleted bigint;
begin
  delete from public.calendar_entries c where c.id = p_id and c.user_id = v_me returning c.id into v_deleted;
  if v_deleted is null then
    perform app.fail(404, 'not_found', '找不到行程');
  end if;
end $$;

-- ------------------------------------------------------------
-- 交流紀錄與計數
-- ------------------------------------------------------------
create or replace function public.api_list_exchanges() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  return coalesce((
    select jsonb_agg(app.exchange_record_json(v_me, x.id) order by x.happened_at desc, x.id desc)
    from public.exchange_records x
    where x.user_id = v_me or x.partner_id = v_me
  ), '[]'::jsonb);
end $$;

create or replace function public.api_create_exchange(p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_title text;
  v_at timestamp;
  v_note text;
  v_partner bigint;
  v_eid bigint;
  v_id bigint;
begin
  if jsonb_typeof(p_body) is distinct from 'object' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_title := app.req_text(p_body, 'title', 100);
  v_at := app.event_body_ts(p_body, 'happened_at', true);
  v_note := app.req_text(p_body, 'note', 2000, true);
  if p_body ? 'partner_id' and jsonb_typeof(p_body -> 'partner_id') <> 'null' then
    v_partner := (p_body ->> 'partner_id')::bigint;
    if not app.is_connected(v_me, v_partner) then
      perform app.fail(403, 'not_connected', '建立連結後才能記錄交流');
    end if;
  end if;
  if v_at > app.now_tpe() then
    perform app.fail(422, 'future_time', '交流時間不能晚於現在');
  end if;
  if p_body ? 'event_id' and jsonb_typeof(p_body -> 'event_id') <> 'null' then
    v_eid := (p_body ->> 'event_id')::bigint;
    if not app.can_view_event(v_eid, v_me) then
      perform app.fail(404, 'event_not_found', '找不到活動');
    end if;
    if not exists (
      select 1 from public.events e
       where e.id = v_eid
         and (e.host_id = v_me or exists (
               select 1 from public.event_rsvps r
                where r.event_id = e.id and r.user_id = v_me and r.status = 'going'))
    ) then
      perform app.fail(403, 'not_participant', '只有參加者才能關聯此活動');
    end if;
  end if;
  perform app.rate_limit(v_me, 'create_exchange', 120, interval '1 hour');
  if (select count(*) from public.exchange_records x where x.user_id = v_me) >= 1000 then
    perform app.fail(409, 'too_many_exchanges', '交流紀錄數量已達上限（1000 筆），請先刪除舊紀錄');
  end if;
  insert into public.exchange_records (user_id, partner_id, event_id, title, happened_at, note)
  values (v_me, v_partner, v_eid, v_title, v_at, v_note)
  returning id into v_id;
  return app.exchange_record_json(v_me, v_id);
end $$;

create or replace function public.api_delete_exchange(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_deleted bigint;
begin
  delete from public.exchange_records x where x.id = p_id and x.user_id = v_me returning x.id into v_deleted;
  if v_deleted is null then
    perform app.fail(404, 'not_found', '找不到交流紀錄');
  end if;
end $$;

create or replace function public.api_get_counters() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me bigint := app.require_me();
begin
  return jsonb_build_object(
    'unread_messages', app.unread_total(v_me),
    'pending_invitations', (select count(*)::int from public.invitations i
                             where i.receiver_id = v_me and i.status = 'pending'),
    'pending_community_invites', (select count(*)::int from public.community_join_requests r
                                   where r.user_id = v_me and r.direction = 'invite' and r.status = 'pending'),
    'pending_join_requests', (select count(*)::int from public.community_join_requests r
                               where r.direction = 'request' and r.status = 'pending'
                                 and app.is_community_admin(r.community_id, v_me)));
end $$;

-- ------------------------------------------------------------
-- 權限：app.* 內部函式不對外；public.api_* 只給 authenticated
-- ------------------------------------------------------------
revoke all on function app.event_body_ts(jsonb, text, boolean) from public, anon, authenticated;
revoke all on function app.rsvp_check(boolean, boolean, text, text, boolean) from public, anon, authenticated;
revoke all on function app.event_going_ids(bigint) from public, anon, authenticated;
revoke all on function app.event_maybe_ids(bigint) from public, anon, authenticated;
revoke all on function app.event_my_rsvp(bigint, bigint) from public, anon, authenticated;
revoke all on function app.event_can_edit(bigint, bigint) from public, anon, authenticated;
revoke all on function app.event_rsvp_open(text, timestamp, timestamp) from public, anon, authenticated;
revoke all on function app.event_summary(bigint, bigint) from public, anon, authenticated;
revoke all on function app.event_detail(bigint, bigint) from public, anon, authenticated;
revoke all on function app.calendar_item_event(bigint, bigint) from public, anon, authenticated;
revoke all on function app.calendar_item_entry(bigint) from public, anon, authenticated;
revoke all on function app.exchange_record_json(bigint, bigint) from public, anon, authenticated;

revoke all on function public.api_list_events(jsonb) from public, anon;
revoke all on function public.api_get_event(bigint) from public, anon;
revoke all on function public.api_create_event(jsonb) from public, anon;
revoke all on function public.api_update_event(bigint, jsonb) from public, anon;
revoke all on function public.api_cancel_event(bigint) from public, anon;
revoke all on function public.api_rsvp_event(bigint, jsonb) from public, anon;
revoke all on function public.api_cancel_rsvp(bigint) from public, anon;
revoke all on function public.api_calendar_window(timestamp, timestamp) from public, anon;
revoke all on function public.api_create_calendar_entry(jsonb) from public, anon;
revoke all on function public.api_update_calendar_entry(bigint, jsonb) from public, anon;
revoke all on function public.api_delete_calendar_entry(bigint) from public, anon;
revoke all on function public.api_list_exchanges() from public, anon;
revoke all on function public.api_create_exchange(jsonb) from public, anon;
revoke all on function public.api_delete_exchange(bigint) from public, anon;
revoke all on function public.api_get_counters() from public, anon;

grant execute on function public.api_list_events(jsonb) to authenticated;
grant execute on function public.api_get_event(bigint) to authenticated;
grant execute on function public.api_create_event(jsonb) to authenticated;
grant execute on function public.api_update_event(bigint, jsonb) to authenticated;
grant execute on function public.api_cancel_event(bigint) to authenticated;
grant execute on function public.api_rsvp_event(bigint, jsonb) to authenticated;
grant execute on function public.api_cancel_rsvp(bigint) to authenticated;
grant execute on function public.api_calendar_window(timestamp, timestamp) to authenticated;
grant execute on function public.api_create_calendar_entry(jsonb) to authenticated;
grant execute on function public.api_update_calendar_entry(bigint, jsonb) to authenticated;
grant execute on function public.api_delete_calendar_entry(bigint) to authenticated;
grant execute on function public.api_list_exchanges() to authenticated;
grant execute on function public.api_create_exchange(jsonb) to authenticated;
grant execute on function public.api_delete_exchange(bigint) to authenticated;
grant execute on function public.api_get_counters() to authenticated;
