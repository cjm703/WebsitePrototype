-- One case board shared through verified application sessions. Browsers never
-- receive direct table access; the Edge Function uses its service-role client.
create table if not exists public.app_evidence_boards (
  id text primary key check (id = 'default'),
  revision bigint not null default 0 check (revision >= 0),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(data) = 'object'),
  check (data->>'id' is not distinct from id),
  check ((data->>'revision')::bigint is not distinct from revision),
  check (jsonb_typeof(data->'notes') is not distinct from 'array'),
  check (jsonb_typeof(data->'connections') is not distinct from 'array'),
  check (jsonb_array_length(data->'notes') <= 250),
  check (jsonb_array_length(data->'connections') <= 600)
);

-- Durable receipts make a repeated request a no-op even if its response was
-- lost or its entity was subsequently moved, edited, or deleted.
create table if not exists public.app_evidence_board_operations (
  operation_id uuid primary key,
  board_id text not null references public.app_evidence_boards(id) on delete cascade,
  actor_id text not null,
  operation_hash text not null check (operation_hash ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz not null default now()
);

alter table public.app_evidence_boards enable row level security;
alter table public.app_evidence_board_operations enable row level security;
revoke all on public.app_evidence_boards from public, anon, authenticated;
revoke all on public.app_evidence_board_operations from public, anon, authenticated;
grant all on public.app_evidence_boards to service_role;
grant all on public.app_evidence_board_operations to service_role;

insert into public.app_evidence_boards (id, revision, data)
values ('default', 0, jsonb_build_object(
  'id', 'default', 'title', 'The Case · Evidence Board', 'revision', 0,
  'notes', '[]'::jsonb, 'connections', '[]'::jsonb,
  'recentOperations', '[]'::jsonb, 'updatedAt', now()
)) on conflict (id) do nothing;

create or replace function public.evidence_board_compare_and_swap(
  p_expected_revision bigint,
  p_next_state jsonb,
  p_operation_id uuid,
  p_actor_id text,
  p_operation_hash text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  board public.app_evidence_boards%rowtype;
  receipt public.app_evidence_board_operations%rowtype;
begin
  select * into board from public.app_evidence_boards where id = 'default' for update;
  if not found then raise exception 'Evidence Board not initialized'; end if;

  select * into receipt from public.app_evidence_board_operations where operation_id = p_operation_id;
  if found then
    if receipt.actor_id <> p_actor_id or receipt.operation_hash <> p_operation_hash then
      return jsonb_build_object('applied', false, 'conflict', true, 'state', board.data);
    end if;
    return jsonb_build_object('applied', false, 'duplicate', true, 'state', board.data);
  end if;

  if board.revision <> p_expected_revision then
    return jsonb_build_object('applied', false, 'state', board.data);
  end if;
  if p_actor_id is null or length(p_actor_id) = 0 or p_operation_id is null
    or p_operation_hash is null or p_operation_hash !~ '^[0-9a-f]{64}$'
    or p_next_state->>'id' is distinct from 'default'
    or (p_next_state->>'revision')::bigint is distinct from board.revision + 1
    or jsonb_typeof(p_next_state->'recentOperations') is distinct from 'array'
    or jsonb_array_length(p_next_state->'recentOperations') > 500
    or not ((p_next_state->'recentOperations') ? p_operation_id::text) then
    raise exception 'Invalid Evidence Board transaction';
  end if;

  update public.app_evidence_boards
  set revision = board.revision + 1, data = p_next_state, updated_at = now()
  where id = 'default';
  insert into public.app_evidence_board_operations (operation_id, board_id, actor_id, operation_hash)
  values (p_operation_id, 'default', p_actor_id, p_operation_hash);
  return jsonb_build_object('applied', true, 'state', p_next_state);
end;
$$;

revoke all on function public.evidence_board_compare_and_swap(bigint, jsonb, uuid, text, text) from public, anon, authenticated;
grant execute on function public.evidence_board_compare_and_swap(bigint, jsonb, uuid, text, text) to service_role;
