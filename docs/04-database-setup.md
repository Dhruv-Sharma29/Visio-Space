# Supabase setup

This doc answers how to set up the Supabase database for VisioSpace, which migrations an existing project needs, and how to read the pilot metrics.

The app's Supabase URL must match the project selected in the dashboard.

## Empty project

Run the complete `supabase/bootstrap.sql` in Supabase SQL Editor as `postgres`.
It initializes the tables, helper functions, ownership triggers, and RLS policies
needed by the current app, including the October board-persistence fix.
It runs in a transaction and refuses to run against a public schema that already
contains tables. It does not delete existing auth users.

The historical migration files are not a working fresh-install sequence:
several share the same date, the complete foundation repeats the original
foundation, and later `CREATE TABLE IF NOT EXISTS` statements do not add columns
to tables created by the foundation. The bootstrap includes those migrations in
dependency order with the missing comment, notification, and activity columns.
Folder and history policies are limited to workspace or board access, and the
collaborator RPC checks board access. The original notification insertion policy
allows any authenticated user to insert a notification; reads remain limited to
the recipient.

Do not replay the historical migrations after bootstrapping. For an existing
installation, use only new incremental migrations after inspecting its schema.

Projects initialized before the workspace-creation fix should run
`supabase/migrations/20261010_fix_workspace_creation_rls.sql`. This lets a creator
read a newly inserted workspace before its membership trigger executes, so
`INSERT ... RETURNING` succeeds instead of falling back to `local-default-ws`.

Projects initialized before 2026-10-22 should run
`supabase/migrations/20261022_fix_board_sharing_permissions.sql`. Without it, any
signed-in user can change the owner and sharing settings of a board shared as
"editor", and can remove its collaborators.

Projects initialized before 2026-12-22 should run
`supabase/migrations/20261222_realtime_authorization_and_sync.sql`. It makes
board Realtime channels private (readers receive, only editors send document
updates), adds the `board_updates` document log, and stops users notifying people
outside a board. Then, in the dashboard under Realtime settings, turn **off**
"Allow public access", or clients can still open public channels.

Projects initialized before 2026-12-23 should run
`supabase/migrations/20261223_privacy_analytics_feedback.sql`. It adds:

- `events`: product analytics (`type`, `board_id`, `user_id`, `created_at`).
  Never card or comment text. Signed-in users insert their own rows for boards
  they can read; no client can read, change or delete any row.
- `feedback`: the feedback button (message up to 2000 characters, optional
  board ID). Insert-only for signed-in users.
- `client_errors`: minimal error monitoring (message and stack up to 2000
  characters, path without query or hash, user agent). Insert-only for
  signed-in users, so it isn't an anonymous spam endpoint; guests' errors
  aren't recorded.
- `delete_my_account()`: deletes the caller's boards (with their members,
  comments, versions, activity and document log), their comments elsewhere,
  notifications, memberships, events, feedback, workspaces, profile and auth
  user. Boards other people created inside the caller's workspaces are moved to
  their creator's oldest workspace first (a creator with no workspace of their
  own would lose that board). Replies to the caller's comments go with them.
  Document-log rows they wrote on others' boards stay, with the author cleared,
  because those boards depend on them. The board owner/workspace guard now
  applies to client roles only, so this function can move boards.
- `pilot_metrics()`: pilot numbers. Not callable from the app.

Read feedback and client errors in the Table Editor.

After applying it, delete a throwaway account from Settings → Account & Security
and confirm its row is gone from Authentication → Users. The PGlite test can't
check that the hosted `postgres` role may delete from `auth.users`.

### Pilot metrics

In the SQL Editor:

```sql
select * from public.pilot_metrics();
select * from public.pilot_metrics(since => '2027-01-10');  -- teams created on or after
```

A team is a board with a `board_created` event.

| Column | Meaning |
|---|---|
| `teams` | boards created since `since` |
| `activated` | 2+ different users recorded events on it within 7 days |
| `completed` | a summary was exported (`summary_exported`) |
| `retention_eligible` | created at least 21 days ago |
| `retained` | eligible, and any event between day 14 and day 21 |

### Hardening and cleanup

`supabase/migrations/20261224_revoke_unneeded_rpc.sql` removes functions the app
never calls from the API. Trigger functions can no longer be called over
`/rest/v1/rpc` (they still run as triggers). The collaborator, pruning and
`user_belongs_to_board` functions are callable by signed-in users only. The
`can_*`/`is_*` helpers stay callable by everyone, because RLS policies run them
as the caller and they only answer about the caller.

`supabase/migrations/20261225_drop_unused_mentions.sql` drops `public.mentions`
and `public.comment_mentions`, empty tables from the v2 comments design.
Mentions are stored as notifications.

## Verification

Confirm SQL Editor reports success. In the signed-in app, create a board, add a
card, refresh, and confirm the board and card remain. Check that its creator has
editor membership, and check the notification panel.

The integration test uses an isolated PostgreSQL database provided by PGlite.
It recreates Supabase's auth roles and helpers, reproduces the original missing
table error, and verifies persistence, RLS isolation, creator access without
membership, workspace creation, viewer/editor collaboration permissions, current
comment/activity fields, notifications, realtime channel authorization, account
deletion, insert-only analytics/feedback/error tables, pilot metrics, and safe
refusal to bootstrap an initialized database. It never connects to a remote database.

PGlite is a development dependency; these tests run with `npm test` and
`npm run release:check`. To run only the database tests:

```sh
node --test supabase/tests/bootstrap.test.mjs
```
