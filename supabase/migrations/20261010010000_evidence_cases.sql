-- Expand the existing board into a DM-only case archive without changing its
-- notes, connections, revisions, or durable operation receipts.
alter table public.app_evidence_boards drop constraint if exists app_evidence_boards_id_check;
alter table public.app_evidence_boards add constraint app_evidence_boards_case_id_check
  check (id = 'default' or id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$');

create index if not exists app_evidence_boards_updated_at_idx
  on public.app_evidence_boards(updated_at desc);

-- The case list transfers only titles/counts/timestamps, never complete boards.
create or replace function public.evidence_cases_list()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', id,
      'title', data->>'title',
      'noteCount', jsonb_array_length(data->'notes'),
      'connectionCount', jsonb_array_length(data->'connections'),
      'updatedAt', coalesce(data->>'updatedAt', updated_at::text)
    ) order by updated_at desc, id
  ), '[]'::jsonb)
  from public.app_evidence_boards;
$$;

create or replace function public.evidence_board_compare_and_swap(
  p_board_id text,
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
  if p_actor_id is distinct from 'dm' or p_operation_id is null
    or p_board_id is null or p_operation_hash is null
    or p_operation_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid Evidence Board transaction';
  end if;

  -- Serialize matching operation IDs even when competing requests target
  -- different cases. A receipt cannot accidentally authorize another case.
  perform pg_advisory_xact_lock(hashtext('evidence-operation'), hashtext(p_operation_id::text));
  select * into board from public.app_evidence_boards where id = p_board_id for update;
  if not found then raise exception 'Evidence case not found'; end if;

  select * into receipt from public.app_evidence_board_operations where operation_id = p_operation_id;
  if found then
    if receipt.actor_id is distinct from p_actor_id
      or receipt.operation_hash is distinct from p_operation_hash
      or receipt.board_id is distinct from p_board_id then
      return jsonb_build_object('applied', false, 'conflict', true, 'state', board.data);
    end if;
    return jsonb_build_object('applied', false, 'duplicate', true, 'state', board.data);
  end if;

  if board.revision <> p_expected_revision then
    return jsonb_build_object('applied', false, 'state', board.data);
  end if;
  if p_next_state->>'id' is distinct from p_board_id
    or (p_next_state->>'revision')::bigint is distinct from board.revision + 1
    or jsonb_typeof(p_next_state->'recentOperations') is distinct from 'array'
    or jsonb_array_length(p_next_state->'recentOperations') > 500
    or not ((p_next_state->'recentOperations') ? p_operation_id::text) then
    raise exception 'Invalid Evidence Board transaction';
  end if;

  update public.app_evidence_boards
  set revision = board.revision + 1, data = p_next_state, updated_at = now()
  where id = p_board_id;
  insert into public.app_evidence_board_operations (operation_id, board_id, actor_id, operation_hash)
  values (p_operation_id, p_board_id, p_actor_id, p_operation_hash);
  return jsonb_build_object('applied', true, 'state', p_next_state);
end;
$$;

-- Preserve the existing RPC signature as a default-case alias. It now uses
-- the same DM guard and board-bound receipt checks as named cases.
create or replace function public.evidence_board_compare_and_swap(
  p_expected_revision bigint,
  p_next_state jsonb,
  p_operation_id uuid,
  p_actor_id text,
  p_operation_hash text
) returns jsonb
language sql
security definer
set search_path = public
as $$
  select public.evidence_board_compare_and_swap(
    'default', p_expected_revision, p_next_state, p_operation_id, p_actor_id, p_operation_hash
  );
$$;

create or replace function public.evidence_case_create(
  p_case_id text,
  p_title text,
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
  initial_state jsonb;
begin
  if p_actor_id is distinct from 'dm' or p_operation_id is null
    or p_case_id is null
    or p_case_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or p_title is null or length(trim(p_title)) = 0 or length(p_title) > 120
    or p_operation_hash is null or p_operation_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid evidence case';
  end if;

  perform pg_advisory_xact_lock(hashtext('evidence-operation'), hashtext(p_operation_id::text));
  -- Serializing creation keeps the archive limit and duplicate case IDs exact.
  perform pg_advisory_xact_lock(hashtext('evidence-cases-create'));

  select * into receipt from public.app_evidence_board_operations where operation_id = p_operation_id;
  if found then
    if receipt.actor_id is distinct from p_actor_id
      or receipt.operation_hash is distinct from p_operation_hash
      or receipt.board_id is distinct from p_case_id then
      return jsonb_build_object('applied', false, 'conflict', true);
    end if;
    select * into board from public.app_evidence_boards where id = p_case_id;
    if not found then raise exception 'Evidence case not found'; end if;
    return jsonb_build_object('applied', false, 'duplicate', true, 'state', board.data);
  end if;

  if exists (select 1 from public.app_evidence_boards where id = p_case_id) then
    return jsonb_build_object('applied', false, 'conflict', true);
  end if;
  if (select count(*) from public.app_evidence_boards) >= 100 then
    return jsonb_build_object('applied', false, 'capacity', true);
  end if;

  initial_state := jsonb_build_object(
    'id', p_case_id, 'title', trim(p_title), 'revision', 0,
    'notes', '[]'::jsonb, 'connections', '[]'::jsonb,
    'recentOperations', jsonb_build_array(p_operation_id::text), 'updatedAt', now()
  );
  insert into public.app_evidence_boards (id, revision, data)
  values (p_case_id, 0, initial_state);
  insert into public.app_evidence_board_operations (operation_id, board_id, actor_id, operation_hash)
  values (p_operation_id, p_case_id, p_actor_id, p_operation_hash);
  return jsonb_build_object('applied', true, 'state', initial_state);
end;
$$;

-- RLS and the original service-only table grants remain in force. Every RPC
-- also stays inaccessible to public browser roles.
revoke all on function public.evidence_cases_list() from public, anon, authenticated;
revoke all on function public.evidence_case_create(text, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.evidence_board_compare_and_swap(text, bigint, jsonb, uuid, text, text) from public, anon, authenticated;
revoke all on function public.evidence_board_compare_and_swap(bigint, jsonb, uuid, text, text) from public, anon, authenticated;
grant execute on function public.evidence_cases_list() to service_role;
grant execute on function public.evidence_case_create(text, text, uuid, text, text) to service_role;
grant execute on function public.evidence_board_compare_and_swap(text, bigint, jsonb, uuid, text, text) to service_role;
grant execute on function public.evidence_board_compare_and_swap(bigint, jsonb, uuid, text, text) to service_role;
