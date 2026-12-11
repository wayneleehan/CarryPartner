-- T5 social：invitations＋messages（12 支 RPC＋推播）。
-- 行為對照 frontend/src/api/mock/handlers/{invitations,messages}.ts（錯誤碼、detail、檢查順序、排序以 mock 為準）。
-- mock 的 dmScript 自動回覆是 demo 專用，不移植。
-- 推播：app.broadcast 對 user:<profile_id> 發 private broadcast（commit 後才送出）；
--   dm.new {message}、unread.update {total}，payload 與 types.ts WsServerEvent.data 相同。

-- ------------------------------------------------------------
-- 內部 helper（app.*；只供本檔與之後的 DEFINER 函式使用，client 不可執行）
-- ------------------------------------------------------------
-- 使用者存在且啟用中（mock 的 requirePeer／invitations 的 receiver 檢查）。
create or replace function app.is_active_profile(p_id bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = p_id and p.is_active)
$$;

-- Invitation DTO（sender／receiver 為 UserSummary）。
create or replace function app.invitation_json(i public.invitations) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', i.id,
    'sender', app.user_summary(i.sender_id),
    'receiver', app.user_summary(i.receiver_id),
    'purpose', i.purpose,
    'message', i.message,
    'status', i.status,
    'post_id', i.post_id,
    'created_at', i.created_at,
    'responded_at', i.responded_at)
$$;

-- Connection DTO：user 為 p_me 以外的另一方。
create or replace function app.connection_json(c public.connections, p_me bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id,
    'user', app.user_summary(case when c.user_a_id = p_me then c.user_b_id else c.user_a_id end),
    'purpose', c.purpose,
    'created_at', c.created_at)
$$;

-- Message DTO。
create or replace function app.message_json(m public.messages) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id,
    'sender_id', m.sender_id,
    'receiver_id', m.receiver_id,
    'body', m.body,
    'created_at', m.created_at,
    'read_at', m.read_at)
$$;

revoke all on function app.is_active_profile(bigint) from public, anon, authenticated;
revoke all on function app.invitation_json(public.invitations) from public, anon, authenticated;
revoke all on function app.connection_json(public.connections, bigint) from public, anon, authenticated;
revoke all on function app.message_json(public.messages) from public, anon, authenticated;

-- ============================================================
-- invitations
-- ============================================================

-- 送出邀請。檢查順序同 mock：輸入驗證 422 → 自己 400 → 對象 404 → 封鎖 403 → 已連結 409 → pending 409 → 貼文 404。
create or replace function public.api_send_invitation(p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_rid bigint;
  v_purpose text;
  v_message text;
  v_post_id bigint;
  v_post jsonb := p_body -> 'post_id';
  v_pending public.invitations;
  v_inv public.invitations;
begin
  if jsonb_typeof(p_body -> 'receiver_id') is distinct from 'number'
     or (p_body ->> 'receiver_id') !~ '^[0-9]{1,18}$' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_rid := (p_body ->> 'receiver_id')::bigint;
  if jsonb_typeof(p_body -> 'purpose') is distinct from 'string'
     or (p_body ->> 'purpose') not in ('course', 'skill', 'interest', 'project', 'event', 'other') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_purpose := p_body ->> 'purpose';
  -- 同 mock：message 原樣保存（不 strip），只檢查型別與 500 字上限；缺或 null 視為空字串。
  if p_body -> 'message' is null or jsonb_typeof(p_body -> 'message') = 'null' then
    v_message := '';
  elsif jsonb_typeof(p_body -> 'message') <> 'string' or char_length(p_body ->> 'message') > 500 then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  else
    v_message := p_body ->> 'message';
  end if;
  if v_post is not null and jsonb_typeof(v_post) <> 'null' then
    if jsonb_typeof(v_post) <> 'number' or (p_body ->> 'post_id') !~ '^[0-9]{1,18}$' then
      perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
    end if;
    v_post_id := (p_body ->> 'post_id')::bigint;
  end if;

  if v_rid = v_me then
    perform app.fail(400, 'cannot_invite_self', '不能邀請自己');
  end if;
  if not app.is_active_profile(v_rid) then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;
  if app.is_blocked_either(v_me, v_rid) then
    perform app.fail(403, 'blocked', '無法與此使用者互動');
  end if;
  if app.is_connected(v_me, v_rid) then
    perform app.fail(409, 'already_connected', '你們已經是交流連結');
  end if;
  v_pending := app.pending_invitation_between(v_me, v_rid);
  if v_pending.id is not null then
    if v_pending.sender_id = v_me then
      perform app.fail(409, 'invitation_pending', '已送出邀請，等待對方回覆');
    end if;
    perform app.fail(409, 'reverse_invitation_pending', '對方已經邀請你，請直接接受');
  end if;
  if v_post_id is not null and not exists (select 1 from public.posts p where p.id = v_post_id) then
    perform app.fail(404, 'post_not_found', '找不到貼文');
  end if;

  perform app.rate_limit(v_me, 'send_invitation', 60, interval '1 hour');

  begin
    insert into public.invitations (sender_id, receiver_id, purpose, message, post_id)
    values (v_me, v_rid, v_purpose, v_message, v_post_id)
    returning * into v_inv;
  exception when unique_violation then
    -- 競態：同一對使用者的另一筆 pending 先寫入（partial unique index）
    v_pending := app.pending_invitation_between(v_me, v_rid);
    if v_pending.id is not null and v_pending.sender_id <> v_me then
      perform app.fail(409, 'reverse_invitation_pending', '對方已經邀請你，請直接接受');
    end if;
    perform app.fail(409, 'invitation_pending', '已送出邀請，等待對方回覆');
  end;
  return app.invitation_json(v_inv);
end $$;

-- 邀請列表：box 預設 received、status 預設 pending；新→舊（created_at desc，同時間 id desc）。
create or replace function public.api_list_invitations(p_query jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_box text := coalesce(p_query ->> 'box', 'received');
  v_status text := coalesce(p_query ->> 'status', 'pending');
begin
  if v_box not in ('received', 'sent') or v_status not in ('pending', 'all') then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  return (
    select coalesce(jsonb_agg(app.invitation_json(i) order by i.created_at desc, i.id desc), '[]'::jsonb)
    from public.invitations i
    where (case when v_box = 'received' then i.receiver_id = v_me else i.sender_id = v_me end)
      and (v_status = 'all' or i.status = 'pending')
  );
end $$;

-- 接受邀請（只有 receiver）：404 not_found → 409 invitation_not_pending → 403 blocked。
create or replace function public.api_accept_invitation(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_inv public.invitations;
  v_conn public.connections;
  v_now timestamp(0) := app.now_tpe();
begin
  select * into v_inv from public.invitations i where i.id = p_id and i.receiver_id = v_me for update;
  if v_inv.id is null then
    perform app.fail(404, 'not_found', '找不到邀請');
  end if;
  if v_inv.status <> 'pending' then
    perform app.fail(409, 'invitation_not_pending', '這則邀請已經處理過了');
  end if;
  if app.is_blocked_either(v_me, v_inv.sender_id) then
    perform app.fail(403, 'blocked', '無法與此使用者互動');
  end if;

  update public.invitations i set status = 'accepted', responded_at = v_now
  where i.id = v_inv.id returning * into v_inv;

  insert into public.connections (user_a_id, user_b_id, purpose, invitation_id, created_at)
  values (least(v_inv.sender_id, v_inv.receiver_id), greatest(v_inv.sender_id, v_inv.receiver_id),
          v_inv.purpose, v_inv.id, v_now)
  on conflict (user_a_id, user_b_id) do nothing
  returning * into v_conn;
  if v_conn.id is null then
    select * into v_conn from public.connections c
    where c.user_a_id = least(v_inv.sender_id, v_inv.receiver_id)
      and c.user_b_id = greatest(v_inv.sender_id, v_inv.receiver_id);
  end if;

  return jsonb_build_object('invitation', app.invitation_json(v_inv), 'connection', app.connection_json(v_conn, v_me));
end $$;

-- 拒絕邀請（只有 receiver）。
create or replace function public.api_decline_invitation(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_inv public.invitations;
begin
  select * into v_inv from public.invitations i where i.id = p_id and i.receiver_id = v_me for update;
  if v_inv.id is null then
    perform app.fail(404, 'not_found', '找不到邀請');
  end if;
  if v_inv.status <> 'pending' then
    perform app.fail(409, 'invitation_not_pending', '這則邀請已經處理過了');
  end if;
  update public.invitations i set status = 'declined', responded_at = app.now_tpe()
  where i.id = v_inv.id returning * into v_inv;
  return app.invitation_json(v_inv);
end $$;

-- 取消邀請（只有 sender）。
create or replace function public.api_cancel_invitation(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_inv public.invitations;
begin
  select * into v_inv from public.invitations i where i.id = p_id and i.sender_id = v_me for update;
  if v_inv.id is null then
    perform app.fail(404, 'not_found', '找不到邀請');
  end if;
  if v_inv.status <> 'pending' then
    perform app.fail(409, 'invitation_not_pending', '這則邀請已經處理過了');
  end if;
  update public.invitations i set status = 'cancelled', responded_at = app.now_tpe()
  where i.id = v_inv.id returning * into v_inv;
  return app.invitation_json(v_inv);
end $$;

-- 我的連結：新→舊；q 比對對方暱稱或 username（不分大小寫、子字串，前後空白忽略）。
create or replace function public.api_list_connections(p_q text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_q text := lower(app.strip_text(p_q));
begin
  return (
    select coalesce(jsonb_agg(app.connection_json(c, v_me) order by c.created_at desc, c.id desc), '[]'::jsonb)
    from public.connections c
    join public.profiles p on p.id = case when c.user_a_id = v_me then c.user_b_id else c.user_a_id end
    where (c.user_a_id = v_me or c.user_b_id = v_me)
      and (v_q = '' or position(v_q in lower(p.nickname)) > 0 or position(v_q in lower(p.username)) > 0)
  );
end $$;

-- 解除連結（任一當事人）。
create or replace function public.api_remove_connection(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_deleted bigint;
begin
  delete from public.connections c
  where c.id = p_id and (c.user_a_id = v_me or c.user_b_id = v_me)
  returning c.id into v_deleted;
  if v_deleted is null then
    perform app.fail(404, 'not_found', '找不到連結');
  end if;
end $$;

-- ============================================================
-- messages
-- ============================================================

-- 對話列表：每位有往來的對象一筆，依最後一則訊息新→舊。
-- unread_count＝對方傳給我且未讀；can_send＝已連結且未互相封鎖。封鎖或解除連結後對話仍保留。
create or replace function public.api_list_conversations() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'peer', app.user_summary(t.peer_id),
        'last_message', app.message_json(m),
        'unread_count', (select count(*) from public.messages u
                          where u.sender_id = t.peer_id and u.receiver_id = v_me and u.read_at is null),
        'can_send', app.is_connected(v_me, t.peer_id) and not app.is_blocked_either(v_me, t.peer_id)
      ) order by m.created_at desc, m.id desc), '[]'::jsonb)
    from (
      select distinct on (x.peer_id) x.peer_id, x.id
      from (
        select s.id, s.created_at, case when s.sender_id = v_me then s.receiver_id else s.sender_id end as peer_id
        from public.messages s
        where (s.sender_id = v_me or s.receiver_id = v_me) and s.sender_id <> s.receiver_id
      ) x
      order by x.peer_id, x.created_at desc, x.id desc
    ) t
    join public.messages m on m.id = t.id
  );
end $$;

-- 與某人的訊息（CursorPage）：before_id 只取更早的；取最新 limit 則（預設 30、夾 1–100），items 依 id 遞增。
create or replace function public.api_list_messages(p_peer_id bigint, p_query jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_limit int;
  v_before bigint;
  v_ids bigint[];
begin
  if not app.is_active_profile(p_peer_id) then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;
  if coalesce(p_query ->> 'limit', '') <> '' and (p_query ->> 'limit') !~ '^-?[0-9]{1,9}$' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_limit := least(greatest(coalesce(nullif(p_query ->> 'limit', '')::int, 30), 1), 100);
  if coalesce(p_query ->> 'before_id', '') <> '' and (p_query ->> 'before_id') !~ '^[0-9]{1,18}$' then
    perform app.fail(422, 'validation_error', '輸入資料格式錯誤');
  end if;
  v_before := nullif(p_query ->> 'before_id', '')::bigint;

  v_ids := array(
    select m.id from public.messages m
    where ((m.sender_id = v_me and m.receiver_id = p_peer_id) or (m.sender_id = p_peer_id and m.receiver_id = v_me))
      and (v_before is null or m.id < v_before)
    order by m.id desc
    limit v_limit + 1);

  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(app.message_json(m) order by m.id), '[]'::jsonb)
                from public.messages m where m.id = any (v_ids[1:v_limit])),
    'has_more', cardinality(v_ids) > v_limit);
end $$;

-- 送私訊。順序同 mock：body 驗證 422 → 對象 404 → 封鎖 403 → 未連結 403 → rate limit 429。
create or replace function public.api_send_message(p_peer_id bigint, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_body text := app.req_text(p_body, 'body', 2000);
  v_msg public.messages;
begin
  if not app.is_active_profile(p_peer_id) then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;
  if app.is_blocked_either(v_me, p_peer_id) then
    perform app.fail(403, 'blocked', '目前無法私訊這位使用者');
  end if;
  if not app.is_connected(v_me, p_peer_id) then
    perform app.fail(403, 'not_connected', '建立連結後才能私訊');
  end if;

  perform app.rate_limit(v_me, 'send_message', 30, interval '1 minute');

  insert into public.messages (sender_id, receiver_id, body)
  values (v_me, p_peer_id, v_body)
  returning * into v_msg;

  perform app.broadcast(array[v_me, p_peer_id], 'dm.new', jsonb_build_object('message', app.message_json(v_msg)));
  perform app.broadcast(array[p_peer_id], 'unread.update', jsonb_build_object('total', app.unread_total(p_peer_id)));
  return app.message_json(v_msg);
end $$;

-- 把對方傳給我、尚未讀的訊息標為已讀（不動我傳出的訊息，也不覆寫既有 read_at）。
create or replace function public.api_mark_read(p_peer_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
  v_total int;
begin
  if not app.is_active_profile(p_peer_id) then
    perform app.fail(404, 'user_not_found', '找不到使用者');
  end if;
  update public.messages m set read_at = app.now_tpe()
  where m.sender_id = p_peer_id and m.receiver_id = v_me and m.read_at is null;
  v_total := app.unread_total(v_me);
  perform app.broadcast(array[v_me], 'unread.update', jsonb_build_object('total', v_total));
  return jsonb_build_object('total', v_total);
end $$;

create or replace function public.api_get_unread_count() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me bigint := app.require_me();
begin
  return jsonb_build_object('total', app.unread_total(v_me));
end $$;

-- ------------------------------------------------------------
-- 權限
-- ------------------------------------------------------------
revoke all on function public.api_send_invitation(jsonb) from public, anon;
revoke all on function public.api_list_invitations(jsonb) from public, anon;
revoke all on function public.api_accept_invitation(bigint) from public, anon;
revoke all on function public.api_decline_invitation(bigint) from public, anon;
revoke all on function public.api_cancel_invitation(bigint) from public, anon;
revoke all on function public.api_list_connections(text) from public, anon;
revoke all on function public.api_remove_connection(bigint) from public, anon;
revoke all on function public.api_list_conversations() from public, anon;
revoke all on function public.api_list_messages(bigint, jsonb) from public, anon;
revoke all on function public.api_send_message(bigint, jsonb) from public, anon;
revoke all on function public.api_mark_read(bigint) from public, anon;
revoke all on function public.api_get_unread_count() from public, anon;

grant execute on function public.api_send_invitation(jsonb) to authenticated;
grant execute on function public.api_list_invitations(jsonb) to authenticated;
grant execute on function public.api_accept_invitation(bigint) to authenticated;
grant execute on function public.api_decline_invitation(bigint) to authenticated;
grant execute on function public.api_cancel_invitation(bigint) to authenticated;
grant execute on function public.api_list_connections(text) to authenticated;
grant execute on function public.api_remove_connection(bigint) to authenticated;
grant execute on function public.api_list_conversations() to authenticated;
grant execute on function public.api_list_messages(bigint, jsonb) to authenticated;
grant execute on function public.api_send_message(bigint, jsonb) to authenticated;
grant execute on function public.api_mark_read(bigint) to authenticated;
grant execute on function public.api_get_unread_count() to authenticated;
