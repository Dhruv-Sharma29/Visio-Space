-- VisioSpace: private realtime channels, CRDT sync storage, notification limits.
--
-- 1. Realtime channels were public, so anyone signed in who knew a board ID could
--    read every edit and broadcast forged board state. Channels are now private
--    and authorised by these policies on realtime.messages:
--      board:<id>       presence, cursors, comment pings, sync requests: board readers
--      board-sync:<id>  Yjs document updates: readers receive, editors send
--    Also turn off "Allow public access" in the dashboard's Realtime settings.
-- 2. board_updates is an append-only log of Yjs updates. boards.ydoc holds a
--    compacted snapshot that includes every update with id <= boards.ydoc_seq.
-- 3. Notifications could be sent by anyone to anyone. Now the sender must be able
--    to read the board and the recipient must belong to it.

-- ─── Access helpers ────────────────────────────────────────────────
-- Same rule as the boards SELECT policy.
create or replace function public.can_read_board(target_board_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.boards b
    where b.id = target_board_id
      and (b.created_by = auth.uid()
        or public.is_workspace_member(b.workspace_id)
        or public.is_board_member(b.id)
        or b.public_access in ('viewer', 'editor'))
  );
$$;

-- Same rule as the boards UPDATE policy.
create or replace function public.can_edit_board(target_board_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.get_board_role(target_board_id) in ('owner', 'editor'), false);
$$;

grant execute on function public.can_read_board(uuid) to authenticated, anon;
grant execute on function public.can_edit_board(uuid) to authenticated, anon;

-- 'board:<uuid>' or 'board-sync:<uuid>' -> uuid; anything else -> null (denied).
create or replace function public.realtime_board_id(topic text)
returns uuid language sql immutable set search_path = public as $$
  select case
    when topic ~* '^board(-sync)?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then substring(topic from '[0-9a-fA-F-]{36}$')::uuid
  end;
$$;

grant execute on function public.realtime_board_id(text) to authenticated, anon;

-- ─── Realtime authorization ────────────────────────────────────────
drop policy if exists "Board readers receive board channels" on realtime.messages;
create policy "Board readers receive board channels" on realtime.messages
  for select to authenticated, anon
  using (public.can_read_board(public.realtime_board_id(realtime.topic())));

drop policy if exists "Board readers send on the board channel" on realtime.messages;
create policy "Board readers send on the board channel" on realtime.messages
  for insert to authenticated, anon
  with check (
    realtime.topic() like 'board:%'
    and public.can_read_board(public.realtime_board_id(realtime.topic()))
  );

drop policy if exists "Board editors send document updates" on realtime.messages;
create policy "Board editors send document updates" on realtime.messages
  for insert to authenticated
  with check (
    realtime.topic() like 'board-sync:%'
    and public.can_edit_board(public.realtime_board_id(realtime.topic()))
  );

-- ─── Yjs document storage ──────────────────────────────────────────
alter table public.boards add column if not exists ydoc text;
alter table public.boards add column if not exists ydoc_seq bigint not null default 0;

create table if not exists public.board_updates (
  id bigint generated always as identity primary key,
  board_id uuid not null references public.boards(id) on delete cascade,
  -- base64 Yjs update. Kept when the author's account is deleted: other
  -- collaborators' documents depend on it.
  "update" text not null check (length("update") <= 4000000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists board_updates_board_id_idx on public.board_updates(board_id, id);

alter table public.board_updates enable row level security;

drop policy if exists "Board readers read document updates" on public.board_updates;
create policy "Board readers read document updates" on public.board_updates
  for select to authenticated, anon
  using (public.can_read_board(board_id));

drop policy if exists "Board editors append document updates" on public.board_updates;
create policy "Board editors append document updates" on public.board_updates
  for insert to authenticated
  with check (created_by = auth.uid() and public.can_edit_board(board_id));

-- No UPDATE or DELETE policies: the log is append-only for clients.
-- Pruning goes through this function, and only removes rows already
-- folded into the board's snapshot.
create or replace function public.prune_board_updates(target_board_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  removed integer;
begin
  if not public.can_edit_board(target_board_id) then
    raise exception 'Unauthorized to compact this board' using errcode = '42501';
  end if;
  delete from public.board_updates u
  using public.boards b
  where b.id = target_board_id and u.board_id = b.id and u.id <= b.ydoc_seq;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

grant execute on function public.prune_board_updates(uuid) to authenticated;

-- A snapshot may only move forward, so a slow client cannot replace a newer
-- snapshot and orphan updates that were already pruned.
create or replace function public.guard_board_snapshot()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.ydoc_seq < old.ydoc_seq then
    raise exception 'Board snapshot is older than the stored one' using errcode = '40001';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_board_snapshot on public.boards;
create trigger guard_board_snapshot
  before update of ydoc, ydoc_seq on public.boards
  for each row execute function public.guard_board_snapshot();

-- ─── Notifications ─────────────────────────────────────────────────
-- The recipient must belong to the board: its creator, a member, someone in its
-- workspace, or someone who has commented on it (link users replied to).
create or replace function public.user_belongs_to_board(target_board_id uuid, target_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.boards b
    where b.id = target_board_id
      and (b.created_by = target_user_id
        or exists (select 1 from public.board_members bm
          where bm.board_id = b.id and bm.user_id = target_user_id)
        or exists (select 1 from public.workspace_members wm
          where wm.workspace_id = b.workspace_id and wm.user_id = target_user_id)
        or exists (select 1 from public.comments c
          where c.board_id = b.id and c.author_id = target_user_id))
  );
$$;

grant execute on function public.user_belongs_to_board(uuid, uuid) to authenticated;

drop policy if exists "Authenticated users can insert notifications" on public.notifications;
drop policy if exists "Users can insert their own notifications" on public.notifications;
drop policy if exists "Board readers notify board members" on public.notifications;
create policy "Board readers notify board members" on public.notifications
  for insert to authenticated
  with check (
    public.can_read_board(board_id)
    and public.user_belongs_to_board(board_id, user_id)
  );

notify pgrst, 'reload schema';
