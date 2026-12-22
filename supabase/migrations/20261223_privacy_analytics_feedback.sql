-- VisioSpace: pre-launch trust work.
--
-- 1. events: privacy-first product analytics. Type, board ID, user ID and time
--    only, never board content. Clients may insert their own rows and read none.
-- 2. feedback: the in-app feedback button. Insert-only for clients.
-- 3. client_errors: minimal error monitoring. Insert-only for signed-in clients.
-- 4. delete_my_account(): removes the caller's boards, comments, memberships,
--    notifications, analytics, feedback, profile and auth user.
-- 5. pilot_metrics(): activation, completion and retention for the pilot.
--    Maintainers only: run it in the SQL Editor.

-- ─── Analytics events ──────────────────────────────────────────────
create table if not exists public.events (
  id bigserial primary key,
  type text not null check (type in ('board_created', 'collaborator_joined', 'notes_imported',
    'cluster_created', 'vote_cast', 'summary_exported', 'feedback_sent')),
  -- No foreign key: pilot metrics survive a board's deletion.
  board_id uuid,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists events_board_id_idx on public.events(board_id, created_at);

alter table public.events enable row level security;

drop policy if exists "Users record their own events" on public.events;
create policy "Users record their own events" on public.events
  for insert to authenticated
  with check (user_id = auth.uid() and (board_id is null or public.can_read_board(board_id)));

-- ─── Feedback ──────────────────────────────────────────────────────
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  board_id uuid references public.boards(id) on delete set null,
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

drop policy if exists "Users send their own feedback" on public.feedback;
create policy "Users send their own feedback" on public.feedback
  for insert to authenticated
  with check (user_id = auth.uid() and (board_id is null or public.can_read_board(board_id)));

-- ─── Client errors ─────────────────────────────────────────────────
create table if not exists public.client_errors (
  id bigserial primary key,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  message text not null check (char_length(message) <= 2000),
  stack text check (char_length(stack) <= 2000),
  path text check (char_length(path) <= 300),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);

alter table public.client_errors enable row level security;

-- Signed-in users only, so the table isn't an anonymous spam endpoint.
drop policy if exists "Users report their own errors" on public.client_errors;
create policy "Users report their own errors" on public.client_errors
  for insert to authenticated
  with check (user_id = auth.uid());

-- ─── Account deletion ──────────────────────────────────────────────
-- The owner/workspace guard applies to client requests only. SQL Editor,
-- service role and SECURITY DEFINER functions (account deletion moves boards
-- between workspaces) run as a different role and are trusted.
create or replace function public.guard_board_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.created_by is distinct from old.created_by
    or new.workspace_id is distinct from old.workspace_id then
    raise exception 'A board''s owner and workspace cannot be changed' using errcode = '42501';
  end if;
  if (new.public_access is distinct from old.public_access
    or new.share_token is distinct from old.share_token)
    and not public.can_manage_board(old.id) then
    raise exception 'Only board members can change sharing settings' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  -- Other people's boards in my workspaces would cascade with them, so move
  -- each to its creator's oldest workspace.
  -- ponytail: a creator with no workspace of their own loses that board; give
  -- them a new workspace here if that ever happens.
  update public.boards b set workspace_id = (
      select w.id from public.workspaces w
      where w.created_by = b.created_by
      order by w.created_at, w.id limit 1)
  where b.workspace_id in (select w.id from public.workspaces w where w.created_by = me)
    and b.created_by <> me
    and exists (select 1 from public.workspaces w where w.created_by = b.created_by);

  -- These tables key boards and workspaces by text, without foreign keys.
  delete from public.board_snapshots where board_id in (select id::text from public.boards where created_by = me);
  delete from public.board_projects where workspace_id in (select id::text from public.workspaces where created_by = me);

  -- Cascades to the boards' members, comments, versions, activity and document log.
  delete from public.boards where created_by = me;
  delete from public.comments where author_id = me;
  delete from public.notifications where user_id = me;
  delete from public.board_members where user_id = me;
  delete from public.workspace_members where user_id = me;
  delete from public.events where user_id = me;
  delete from public.feedback where user_id = me;
  delete from public.workspaces where created_by = me;
  delete from public.profiles where id = me;
  -- board_updates.created_by and client_errors.user_id become null.
  delete from auth.users where id = me;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ─── Pilot metrics ─────────────────────────────────────────────────
-- A team is a board with a board_created event.
--   activated: 2+ distinct users recorded events on it within 7 days
--   completed: a summary was exported
--   retention_eligible: created at least 21 days ago
--   retained: eligible, with any event between day 14 and day 21
create or replace function public.pilot_metrics(since timestamptz default null)
returns table (teams bigint, activated bigint, completed bigint, retention_eligible bigint, retained bigint)
language sql stable security definer set search_path = public as $$
  with team_boards as (
    select board_id, min(created_at) as started
    from public.events
    where type = 'board_created' and board_id is not null
    group by board_id
    having min(created_at) >= coalesce(since, '-infinity'::timestamptz)
  )
  select
    count(*),
    count(*) filter (where (select count(distinct e.user_id) from public.events e
      where e.board_id = t.board_id and e.created_at < t.started + interval '7 days') >= 2),
    count(*) filter (where exists (select 1 from public.events e
      where e.board_id = t.board_id and e.type = 'summary_exported')),
    count(*) filter (where t.started <= now() - interval '21 days'),
    count(*) filter (where t.started <= now() - interval '21 days' and exists (select 1 from public.events e
      where e.board_id = t.board_id
        and e.created_at >= t.started + interval '14 days'
        and e.created_at < t.started + interval '21 days'))
  from team_boards t;
$$;

revoke all on function public.pilot_metrics(timestamptz) from public, anon, authenticated;
