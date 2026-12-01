-- Keep existing player passwords and sessions during the sign-in change.
alter table public.wp4_profile_access
  drop constraint wp4_player_password_identity,
  add constraint wp4_password_login_name check (login_name is null or password_hash is not null);

create function public.wp4_login_profiles() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', player->>'id', 'name', player->>'name') order by position), '[]'::jsonb)
  from public.wp4_campaign_state campaign
  cross join lateral jsonb_array_elements(campaign.payload->'characters') with ordinality as roster(player, position)
  where campaign.singleton and player->>'id' <> 'dm';
$$;

create function public.wp4_profile_password_candidate(target_profile text) returns jsonb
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

  select * into credential from public.wp4_profile_access
    where profile_id = target_profile and password_hash is not null for update;
  if not found then return null; end if;
  if credential.password_window > now() - interval '5 minutes' and credential.password_attempts >= 10 then
    return '{"blocked":true}'::jsonb;
  end if;
  update public.wp4_profile_access
    set password_attempts = case when password_window <= now() - interval '5 minutes' then 1 else password_attempts + 1 end,
        password_window = case when password_window <= now() - interval '5 minutes' then now() else password_window end
    where profile_id = target_profile;
  return jsonb_build_object('passwordHash', credential.password_hash);
end;
$$;

create function public.wp4_open_password_session(target_profile text, expected_digest text, session_hash text) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.wp4_campaign_state where singleton for share;
  if target_profile <> 'dm' and not exists (
    select 1 from public.wp4_campaign_state campaign
      cross join lateral jsonb_array_elements(campaign.payload->'characters') as player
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

create function public.wp4_set_profile_password(target_profile text, actor_session text, digest text) returns text
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.wp4_campaign_state where singleton for share;
  perform 1 from public.wp4_profile_access where profile_id = 'dm' for update;
  perform 1 from public.wp4_sessions
    where token_hash = actor_session and profile_id = 'dm' and expires_at > now() for share;
  if not found then return 'expired'; end if;
  if target_profile <> 'dm' and not exists (
    select 1 from public.wp4_campaign_state campaign
      cross join lateral jsonb_array_elements(campaign.payload->'characters') as player
    where player->>'id' = target_profile
  ) then return 'missing'; end if;

  insert into public.wp4_profile_access (profile_id, password_hash)
    values (target_profile, digest)
    on conflict (profile_id) do update
      set password_hash = excluded.password_hash, code_hash = null, setup_until = null,
          password_attempts = 0, password_window = now(), updated_at = now();
  delete from public.wp4_sessions where profile_id = target_profile and token_hash <> actor_session;
  if target_profile = 'dm' then delete from public.wp4_dm_browsers; end if;
  return 'saved';
end;
$$;

-- An existing trusted browser can sign in until the DM sets the first password.
create or replace function public.wp4_open_dm_browser_session(browser_hash text, session_hash text) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.wp4_profile_access where profile_id = 'dm' and password_hash is null for share;
  if not found then return false; end if;
  perform 1 from public.wp4_dm_browsers where token_hash = browser_hash and expires_at > now() for share;
  if not found then return false; end if;
  delete from public.wp4_sessions where expires_at <= now();
  insert into public.wp4_sessions (token_hash, profile_id, expires_at) values (session_hash, 'dm', now() + interval '14 days');
  return true;
end;
$$;

revoke all on function public.wp4_login_profiles(), public.wp4_profile_password_candidate(text),
  public.wp4_open_password_session(text, text, text), public.wp4_set_profile_password(text, text, text)
  from public, anon, authenticated;
grant execute on function public.wp4_login_profiles(), public.wp4_profile_password_candidate(text),
  public.wp4_open_password_session(text, text, text), public.wp4_set_profile_password(text, text, text)
  to service_role;
