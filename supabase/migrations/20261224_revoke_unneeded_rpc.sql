-- VisioSpace: stop exposing functions over the API that clients never call.
-- Found by the Supabase security advisor after the 20261222/20261223 migrations.
--
-- Trigger functions run as triggers whatever their EXECUTE grants; callable over
-- /rest/v1/rpc they do nothing useful. user_belongs_to_board(board, user) lets a
-- caller ask about any user, so only the notifications policy (run as the
-- authenticated caller) needs it, not anon. The collaborator and pruning RPCs
-- already refuse signed-out callers; this removes them from anon's API surface.
-- The can_*/is_* helpers stay callable: RLS policies for anon and authenticated
-- evaluate them as the caller, and they only answer about the caller.

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_new_workspace() from public, anon, authenticated;
revoke execute on function public.handle_new_board() from public, anon, authenticated;
revoke execute on function public.guard_board_update() from public, anon, authenticated;
revoke execute on function public.guard_board_snapshot() from public, anon, authenticated;

revoke execute on function public.user_belongs_to_board(uuid, uuid) from public, anon;
revoke execute on function public.prune_board_updates(uuid) from public, anon;
revoke execute on function public.invite_board_collaborator(uuid, text, text) from public, anon;
revoke execute on function public.update_board_collaborator_role(uuid, uuid, text) from public, anon;
revoke execute on function public.remove_board_collaborator(uuid, uuid) from public, anon;
revoke execute on function public.get_board_collaborators(uuid) from public, anon;

grant execute on function public.user_belongs_to_board(uuid, uuid) to authenticated;
grant execute on function public.prune_board_updates(uuid) to authenticated;
grant execute on function public.invite_board_collaborator(uuid, text, text) to authenticated;
grant execute on function public.update_board_collaborator_role(uuid, uuid, text) to authenticated;
grant execute on function public.remove_board_collaborator(uuid, uuid) to authenticated;
grant execute on function public.get_board_collaborators(uuid) to authenticated;

notify pgrst, 'reload schema';
