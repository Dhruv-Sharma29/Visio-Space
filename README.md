# VisioSpace

A free, open-source collaborative whiteboard for **student project teams turning user-interview notes into a problem statement**. Paste your notes, get one card per quote tagged with the interview it came from, group the quotes into themes, vote, and export a one-page synthesis summary for your report or viva.

It runs on an infinite canvas (cards, shapes, connectors, groups, vote dots, comments, version history), works offline in the browser, and syncs live between teammates when connected to Supabase.

VisioSpace is a student project. It's free and non-commercial.

![Two teammates editing the same board](docs/demo-two-editors.gif)

*Two browser tabs on one board, left and right. B drags a quote into a theme and A sees it live, with B's cursor. A adds votes and B sees them. A presses Undo, which removes only A's own last change. Recorded in local mode, where tabs sync through the browser; the same sync runs over Supabase Realtime between computers.*

## The core flow

1. **Start**: on first open, try the sample board (fictional notes from 3 interviews), or create a board from the **Interview synthesis** template.
2. **Import notes**: Import → *Interview notes*. Paste one quote per line or per paragraph and set the interview label ("Interview 1"); each quote becomes a card tagged with it. An **anonymise** step replaces interviewees' names with codes before anything is saved.
3. **Cluster**: drag quotes into groups and name each group as a theme.
4. **Vote**: everyone places vote dots on the themes that matter most.
5. **Decide**: write the problem statement (`<user> needs <need> because <insight>`).
6. **Export**: Export → *Summary PDF* or *Summary MD*: themes ranked by votes, each with its supporting quotes and sources, plus the problem statement.

## How sync works

Real-time sync was rebuilt in this version. The old design broadcast the **entire board** on every change and each receiver replaced its board with it (last write wins for the whole board), over a public realtime channel.

```
Before:  edit → broadcast ENTIRE board (150 ms leading-edge throttle, public channel)
                → save ENTIRE board JSON
         remote board → replace local board → re-broadcast (echo)

After:   edit → Y.Doc (one Y.Map per element type, one Y.Map of fields per element)
              ├→ Yjs delta → private channel board-sync:<id>   (readers receive, editors send)
              └→ append to board_updates                       (editors only, RLS)
         remote delta → Y.applyUpdate → store mirrors the doc
         open board → snapshot + later updates; reconnect → ask peers for anything missed
```

- Edits to different cards, or to different fields of one card (one person moves it while another retitles it), all survive. Two edits to the same field converge to one value on every client.
- **Undo is per user**: it reverts only your own changes, never a teammate's.
- A board stays read-only until its document has loaded, and failed saves are retried instead of dropped.
- Code: [`src/sync/boardSync.ts`](src/sync/boardSync.ts) (engine), [`src/sync/boardPersistence.ts`](src/sync/boardPersistence.ts) (storage), [`src/services/realtimeService.ts`](src/services/realtimeService.ts) (transport).

### Results

Measured with a headless harness that runs the real sync code (and a faithful re-implementation of the old one) with 4 simulated clients, random concurrent edits and 20–120 ms latency. Seed 42; rerun with `npm run bench:sync`. Full method and caveats: [docs/sync-results.md](docs/sync-results.md).

| Board size | Lost edits: old | Lost edits: new | Data per edit: old | Data per edit: new | Idle messages (2 s): old → new |
|---|---:|---:|---:|---:|---:|
| 100 cards | 69.3% | 0% | 45.1 KB | 312 B | 0 → 0 |
| 1,000 cards | 61.3% | 0% | 471.8 KB | 321 B | 0 → 0 |
| 5,000 cards | 58.5% | 0% | 2.38 MB | 331 B | 23 → 0 |

With 5% message loss, the new sync still converges on every client; about 2% of edits end with the other of two concurrent writes winning (see the results doc). These numbers come from a simulated network, not real browsers. Real latency on a deployment has not been measured yet.

## Security

Permissions are enforced by the database, not the client:

- **Tables**: row-level security on boards, members, comments, versions, activity, notifications and the sync log.
- **Realtime channels**: board channels are private. Policies on `realtime.messages` let board readers listen, and only editors send document updates. Strangers, removed collaborators and anonymous visitors to private boards see nothing.
- **Notifications** can only be sent by someone who can read the board, to someone who belongs to it.
- All of this is tested against a local PostgreSQL (PGlite) that recreates Supabase's auth roles: [`supabase/tests/bootstrap.test.mjs`](supabase/tests/bootstrap.test.mjs). Run `npm test`.

Setup steps, including turning off Realtime public access, are in [supabase/README.md](supabase/README.md).

## Privacy and your data

- **Settings → Account & Security → Your Data**: *Download my data* exports your profile, boards and comments as JSON; *Delete my account* removes your boards, comments, memberships and login. Boards other people created stay.
- Usage analytics record only the kind of action, the board and the account (for example "board created", "summary exported"), never board content. Maintainers read pilot metrics with `public.pilot_metrics()` in the SQL editor; clients can't read events.
- Crash reports and the in-app **Feedback** form are stored for signed-in users only.
- Interview notes often contain personal details of the people interviewed: use the anonymise step on import.
- A plain-language privacy note is linked from Settings, the sign-in screen and the feedback form.

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:5173. Without Supabase settings the app runs locally in your browser (boards in localStorage, live sync between your own tabs).

For accounts, sharing and live collaboration, create a Supabase project, run [`supabase/bootstrap.sql`](supabase/bootstrap.sql) in its SQL editor, and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `.env`. See [supabase/README.md](supabase/README.md).

## Scripts

- `npm run dev`: development server
- `npm test`: unit, sync and database-policy tests
- `npm run bench:sync`: sync harness; writes `docs/sync-results.md`
- `npm run lint`: Oxlint
- `npm run build`: type-check and production build
- `npm run release:check`: lint, tests and build

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `V` / `N` / `T` / `D` | Select / card / text / vote dot |
| `S` / `C` / `G` | Shape / connector / group |
| `H` or `Space` | Pan |
| `M` | Comment |
| `Cmd/Ctrl + F` | Search |
| `Cmd/Ctrl + Z` / `Cmd/Ctrl + Shift + Z` | Undo / redo (your own changes) |
| `Cmd/Ctrl + E` | Export |
| `F` | Zoom to fit |
| `Delete` | Delete selection |

## Tech stack

React 19, TypeScript, Vite, Konva, Zustand, Yjs, Supabase (Postgres, Auth, Realtime), jsPDF, Oxlint, PGlite for database tests.

## Contributors

Built by Dhruv Sharma with Akhil-00001, HIMU_BUTOLA, Jatin Kukkar and NewUsername (by commit author name; see the git history for who built what).

## License

See [LICENSE](LICENSE).
