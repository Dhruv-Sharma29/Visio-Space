# Security and privacy

This doc answers who can read and change a board, how that is enforced and tested, and what data VisioSpace stores about you.

## Security

Permissions are enforced by the database, not the client:

- **Tables**: row-level security on boards, members, comments, versions, activity, notifications and the sync log.
- **Realtime channels**: board channels are private. Policies on `realtime.messages` let board readers listen, and only editors send document updates. Strangers, removed collaborators and anonymous visitors to private boards see nothing.
- **Notifications** can only be sent by someone who can read the board, to someone who belongs to it.
- All of this is tested against a local PostgreSQL (PGlite) that recreates Supabase's auth roles: [`supabase/tests/bootstrap.test.mjs`](../supabase/tests/bootstrap.test.mjs). Run `npm test`.

Setup steps, including turning off Realtime public access, are in [04-database-setup.md](04-database-setup.md).

## Privacy and your data

- **Settings → Account & Security → Your Data**: *Download my data* exports your profile, boards and comments as JSON; *Delete my account* removes your boards, comments, memberships and login. Boards other people created stay.
- Usage analytics record only the kind of action, the board and the account (for example "board created", "summary exported"), never board content. Maintainers read pilot metrics with `public.pilot_metrics()` in the SQL editor; clients can't read events.
- Crash reports and the in-app **Feedback** form are stored for signed-in users only.
- Interview notes often contain personal details of the people interviewed: use the anonymise step on import.
- A plain-language privacy note is linked from Settings, the sign-in screen and the feedback form.
