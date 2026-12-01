alter table public.wp4_profile_access alter column code_hash drop not null;
alter table public.wp4_profile_access
  add column login_name text unique check (login_name is null or (login_name ~ '^[a-z0-9][a-z0-9_.-]{2,47}$' and login_name <> 'dm')),
  add column password_hash text check (password_hash is null or password_hash ~ '^pbkdf2-sha256[$]600000[$][a-f0-9]{32}[$][a-f0-9]{64}$'),
  add column password_attempts integer not null default 0,
  add column password_window timestamptz not null default now(),
  add constraint wp4_player_password_identity check (
    (login_name is null and password_hash is null) or (profile_id <> 'dm' and login_name is not null and password_hash is not null)
  );

create table public.wp4_dm_browsers (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null
);

create table public.wp4_password_requests (
  singleton boolean primary key default true check (singleton),
  window_start timestamptz not null default now(),
  attempts integer not null default 0
);
insert into public.wp4_password_requests default values;

alter table public.wp4_dm_browsers enable row level security;
alter table public.wp4_password_requests enable row level security;
revoke all on public.wp4_dm_browsers, public.wp4_password_requests from public, anon, authenticated;
grant select, insert, update, delete on public.wp4_dm_browsers, public.wp4_password_requests to service_role;

create function public.wp4_password_candidate(requested_name text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  credential public.wp4_profile_access%rowtype;
  admitted boolean;
begin
  update public.wp4_password_requests
    set attempts = case when window_start <= now() - interval '1 minute' then 1 else attempts + 1 end,
        window_start = case when window_start <= now() - interval '1 minute' then now() else window_start end
    where singleton and (attempts < 90 or window_start <= now() - interval '1 minute')
    returning true into admitted;
  if admitted is null then return '{"blocked":true}'::jsonb; end if;

  select * into credential from public.wp4_profile_access where login_name = requested_name for update;
  if not found then return null; end if;
  if credential.password_window > now() - interval '5 minutes' and credential.password_attempts >= 10 then
    return '{"blocked":true}'::jsonb;
  end if;
  update public.wp4_profile_access
    set password_attempts = case when password_window <= now() - interval '5 minutes' then 1 else password_attempts + 1 end,
        password_window = case when password_window <= now() - interval '5 minutes' then now() else password_window end
    where profile_id = credential.profile_id;
  return jsonb_build_object('profileId', credential.profile_id, 'passwordHash', credential.password_hash);
end;
$$;

create function public.wp4_set_player_login(target_profile text, requested_name text, digest text) returns text
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.wp4_campaign_state where singleton for share;
  if target_profile = 'dm' or not exists (
    select 1 from public.wp4_campaign_state c
      cross join lateral jsonb_array_elements(c.payload->'characters') as player
    where player->>'id' = target_profile
  ) then return 'missing'; end if;

  insert into public.wp4_profile_access (profile_id, login_name, password_hash)
    values (target_profile, requested_name, digest)
    on conflict (profile_id) do update
      set login_name = excluded.login_name, password_hash = excluded.password_hash, code_hash = null,
          password_attempts = 0, password_window = now(), updated_at = now();
  delete from public.wp4_sessions where profile_id = target_profile;
  return 'saved';
exception when unique_violation then
  return 'taken';
end;
$$;

create function public.wp4_open_player_session(target_profile text, expected_digest text, session_hash text) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.wp4_campaign_state where singleton for share;
  if target_profile = 'dm' or not exists (
    select 1 from public.wp4_campaign_state c
      cross join lateral jsonb_array_elements(c.payload->'characters') as player
    where player->>'id' = target_profile
  ) then return false; end if;
  update public.wp4_profile_access set password_attempts = 0, password_window = now()
    where profile_id = target_profile and password_hash = expected_digest;
  if not found then return false; end if;
  delete from public.wp4_sessions where expires_at <= now();
  insert into public.wp4_sessions (token_hash, profile_id, expires_at)
    values (session_hash, target_profile, now() + interval '14 days');
  return true;
end;
$$;

create function public.wp4_open_dm_session(supplied_hash text, session_hash text, browser_hash text, recovery_hash text default null)
returns text language plpgsql set search_path = '' as $$
declare
  credential public.wp4_profile_access%rowtype;
begin
  select * into credential from public.wp4_profile_access where profile_id = 'dm' and code_hash = supplied_hash for update;
  if not found then return null; end if;
  if credential.setup_until is not null then
    if credential.setup_until <= now() then return null; end if;
    if recovery_hash is null then return ''; end if;
    if recovery_hash = supplied_hash then return null; end if;
    update public.wp4_profile_access set code_hash = recovery_hash, setup_until = null, updated_at = now()
      where profile_id = 'dm';
  elsif recovery_hash is not null then
    return null;
  end if;
  delete from public.wp4_sessions where expires_at <= now();
  delete from public.wp4_dm_browsers where expires_at <= now();
  insert into public.wp4_sessions (token_hash, profile_id, expires_at) values (session_hash, 'dm', now() + interval '14 days');
  insert into public.wp4_dm_browsers (token_hash, expires_at) values (browser_hash, now() + interval '90 days');
  return 'dm';
end;
$$;

create function public.wp4_open_dm_browser_session(browser_hash text, session_hash text) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.wp4_dm_browsers where token_hash = browser_hash and expires_at > now() for share;
  if not found then return false; end if;
  delete from public.wp4_sessions where expires_at <= now();
  insert into public.wp4_sessions (token_hash, profile_id, expires_at) values (session_hash, 'dm', now() + interval '14 days');
  return true;
end;
$$;

create function public.wp4_remember_dm_browser(session_hash text, browser_hash text) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.wp4_sessions where token_hash = session_hash and profile_id = 'dm' and expires_at > now() for share;
  if not found then return false; end if;
  delete from public.wp4_dm_browsers where expires_at <= now();
  insert into public.wp4_dm_browsers (token_hash, expires_at) values (browser_hash, now() + interval '90 days');
  return true;
end;
$$;

revoke all on function public.wp4_password_candidate(text), public.wp4_set_player_login(text, text, text),
  public.wp4_open_player_session(text, text, text), public.wp4_open_dm_session(text, text, text, text),
  public.wp4_open_dm_browser_session(text, text), public.wp4_remember_dm_browser(text, text) from public, anon, authenticated;
grant execute on function public.wp4_password_candidate(text), public.wp4_set_player_login(text, text, text),
  public.wp4_open_player_session(text, text, text), public.wp4_open_dm_session(text, text, text, text),
  public.wp4_open_dm_browser_session(text, text), public.wp4_remember_dm_browser(text, text) to service_role;
