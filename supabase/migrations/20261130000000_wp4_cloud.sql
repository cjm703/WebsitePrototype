-- WP4 has its own campaign, profile credentials, sessions, and settings.
-- Only the WP4 Edge Function can access these tables through the Data API.
create table public.wp4_campaign_state (
  singleton boolean primary key default true check (singleton),
  revision bigint not null default 0 check (revision >= 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now()
);

insert into public.wp4_campaign_state (payload) values (
  '{"format":"wp4","version":1,"name":"New campaign","characters":[],"quests":[],"lore":[],"places":[],"sessions":[],"encounter":{"round":1,"activeId":null,"combatants":[]}}'
);

create table public.wp4_profile_access (
  profile_id text primary key check (char_length(profile_id) between 1 and 100),
  code_hash text not null unique check (code_hash ~ '^[a-f0-9]{64}$'),
  setup_until timestamptz check (setup_until is null or profile_id = 'dm'),
  updated_at timestamptz not null default now()
);

create table public.wp4_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  profile_id text not null references public.wp4_profile_access(profile_id) on delete cascade,
  expires_at timestamptz not null
);
create index wp4_sessions_profile_idx on public.wp4_sessions (profile_id);
create index wp4_sessions_expiry_idx on public.wp4_sessions (expires_at);

create table public.wp4_profile_settings (
  profile_id text not null check (char_length(profile_id) between 1 and 100),
  setting text not null check (char_length(setting) between 1 and 500),
  value jsonb not null,
  primary key (profile_id, setting)
);

alter table public.wp4_campaign_state enable row level security;
alter table public.wp4_profile_access enable row level security;
alter table public.wp4_sessions enable row level security;
alter table public.wp4_profile_settings enable row level security;
revoke all on public.wp4_campaign_state, public.wp4_profile_access, public.wp4_sessions, public.wp4_profile_settings from public, anon, authenticated;
grant select, insert, update, delete on public.wp4_campaign_state, public.wp4_profile_access, public.wp4_sessions, public.wp4_profile_settings to service_role;

create function public.wp4_open_session(
  supplied_hash text, session_hash text, replacement_hash text default null
) returns text
language plpgsql set search_path = '' as $$
declare
  credential public.wp4_profile_access%rowtype;
begin
  perform 1 from public.wp4_campaign_state where singleton for share;
  select * into credential from public.wp4_profile_access where code_hash = supplied_hash for update;
  if not found then return null; end if;
  if credential.profile_id <> 'dm' and not exists (
    select 1 from public.wp4_campaign_state c
    cross join lateral jsonb_array_elements(c.payload->'characters') as player
    where player->>'id' = credential.profile_id
  ) then return null; end if;

  if credential.setup_until is not null then
    if credential.setup_until <= now() then return null; end if;
    if replacement_hash is null then return ''; end if;
    if replacement_hash = supplied_hash then return null; end if;
    update public.wp4_profile_access set code_hash = replacement_hash, setup_until = null, updated_at = now()
      where profile_id = credential.profile_id;
  elsif replacement_hash is not null then
    return null;
  end if;

  delete from public.wp4_sessions where expires_at <= now();
  insert into public.wp4_sessions (token_hash, profile_id, expires_at)
    values (session_hash, credential.profile_id, now() + interval '14 days');
  return credential.profile_id;
end;
$$;

create function public.wp4_issue_code(target_profile text, replacement_hash text) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.wp4_campaign_state where singleton for share;
  if target_profile = 'dm' or not exists (
    select 1 from public.wp4_campaign_state c
    cross join lateral jsonb_array_elements(c.payload->'characters') as player
    where player->>'id' = target_profile
  ) then return false; end if;

  insert into public.wp4_profile_access (profile_id, code_hash)
    values (target_profile, replacement_hash)
    on conflict (profile_id) do update set code_hash = excluded.code_hash, updated_at = now();
  delete from public.wp4_sessions where profile_id = target_profile;
  return true;
end;
$$;

create function public.wp4_commit_campaign(
  expected_revision bigint, next_payload jsonb, imported_settings jsonb default '[]'::jsonb
) returns bigint
language plpgsql set search_path = '' as $$
declare
  next_revision bigint;
begin
  update public.wp4_campaign_state
    set payload = next_payload, revision = revision + 1, updated_at = now()
    where singleton and revision = expected_revision
    returning revision into next_revision;
  if next_revision is null then return null; end if;

  delete from public.wp4_sessions s where s.profile_id <> 'dm' and not exists (
    select 1 from jsonb_array_elements(next_payload->'characters') as player where player->>'id' = s.profile_id
  );
  insert into public.wp4_profile_settings (profile_id, setting, value)
    select p.profile_id, p.setting, p.value
    from jsonb_to_recordset(imported_settings) as p(profile_id text, setting text, value jsonb)
    on conflict (profile_id, setting) do update set value = excluded.value;
  return next_revision;
end;
$$;

revoke all on function public.wp4_open_session(text, text, text), public.wp4_issue_code(text, text), public.wp4_commit_campaign(bigint, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.wp4_open_session(text, text, text), public.wp4_issue_code(text, text), public.wp4_commit_campaign(bigint, jsonb, jsonb) to service_role;
