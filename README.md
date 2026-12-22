# VisioSpace

[![CI](https://github.com/Dhruv-Sharma29/Visio-Space/actions/workflows/ci.yml/badge.svg)](https://github.com/Dhruv-Sharma29/Visio-Space/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6)
![React](https://img.shields.io/badge/React-19-149eca)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**A free, open-source collaborative whiteboard for student project teams turning user-interview notes into a problem statement, with conflict-free real-time sync and permissions enforced and tested in the database.**

Status: the synthesis flow, sync and database security are built and tested; not deployed yet, and the pilot has not run. 58 tests pass; last green CI: `357f861` on `product-v3`. <!-- TODO: live demo link once deployed. -->

- **What it does:** paste your notes, get one card per quote tagged with the interview it came from, group the quotes into themes, vote, and export a one-page synthesis summary for your report or viva.
- **Scope:** an infinite canvas (cards, shapes, connectors, groups, vote dots, comments, version history) that runs locally in the browser, and syncs live between teammates when connected to Supabase.
- **Proof:** unit, sync and database-policy tests, plus a sync benchmark in which the new sync lost 0% of edits where the previous design lost 58–69% ([results](docs/05-sync-benchmarks.md)).

Built with React 19, TypeScript, Vite, Konva, Zustand, Yjs, Supabase (Postgres, Auth, Realtime), jsPDF, Oxlint, PGlite for database tests.

![Two teammates editing the same board](docs/assets/demo-two-editors.gif)

*Two browser tabs on one board, left and right. B drags a quote card and A sees it move live, with B's cursor. Undo is per user: it reverts only your own changes. Recorded in local mode, where tabs sync through the browser; the same sync runs over Supabase Realtime between computers. How it works: [docs/02-architecture.md](docs/02-architecture.md).*

## How it works

```
Browser app (React 19 + Vite, static build)
├─ UI: Konva canvas, toolbar, dialogs
│    └─ reads and writes the Zustand board store
├─ BoardSync (src/sync/)
│    ├─ one Yjs Y.Doc per board, mirrored into the store
│    ├─ per-user undo, batched sends, retried saves
│    ├─ realtimeService ──► Supabase Realtime
│    └─ boardPersistence ──► Supabase Postgres
└─ Services (src/services/): accounts, boards, sharing, comments,
   notifications, versions, search, analytics, feedback, errors
     └──► Supabase Auth and Postgres

Supabase
├─ Auth: accounts and sessions
├─ Realtime, private channels (policies on realtime.messages)
│    ├─ board:<id>        presence, cursors, comment pings: board readers
│    └─ board-sync:<id>   Yjs updates: readers receive, editors send
└─ Postgres, row-level security on every table
     ├─ profiles, workspaces, boards, members, comments, notifications,
     │  versions, snapshots, activity
     ├─ board_updates: append-only Yjs log, compacted into boards.ydoc
     └─ events, feedback, client_errors: insert-only for clients

Local mode (no Supabase settings)
└─ boards in localStorage; your own tabs sync through BroadcastChannel
```

Edits to different cards, or to different fields of one card (one person moves it while another retitles it), all survive. Two edits to the same field converge to one value on every client. Undo is per user: it reverts only your own changes, never a teammate's. Details: [docs/02-architecture.md](docs/02-architecture.md).

## Results

Measured with a headless harness that runs the real sync code (and a faithful re-implementation of the old one) with 4 simulated clients, random concurrent edits and 20–120 ms latency. Seed 42; rerun with `npm run bench:sync`. Full method and caveats: [docs/05-sync-benchmarks.md](docs/05-sync-benchmarks.md).

| Board size | Lost edits: old | Lost edits: new | Data per edit: old | Data per edit: new | Idle messages (2 s): old → new |
|---|---:|---:|---:|---:|---:|
| 100 cards | 69.3% | 0% | 45.1 KB | 312 B | 0 → 0 |
| 1,000 cards | 61.3% | 0% | 471.8 KB | 321 B | 0 → 0 |
| 5,000 cards | 58.5% | 0% | 2.38 MB | 331 B | 23 → 0 |

These numbers come from a simulated network, not real browsers.

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:5173. Without Supabase settings the app runs locally in your browser (boards in localStorage, live sync between your own tabs).

For accounts, sharing and live collaboration, create a Supabase project, run [`supabase/bootstrap.sql`](supabase/bootstrap.sql) in its SQL editor, and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `.env`. See [docs/04-database-setup.md](docs/04-database-setup.md).

```bash
npm test                # unit, sync and database-policy tests
npm run bench:sync      # sync harness; writes docs/05-sync-benchmarks.md
npm run lint            # Oxlint
npm run build           # type-check and production build
npm run release:check   # lint, tests and build
```

## What changed from the previous version

Real-time sync was rebuilt in this version. The old design broadcast the **entire board** on every change and each receiver replaced its board with it (last write wins for the whole board), over a public realtime channel. See [docs/02-architecture.md](docs/02-architecture.md) and, for permissions, [docs/03-security-and-privacy.md](docs/03-security-and-privacy.md).

## Limitations

- With 5% message loss, the new sync still converges on every client; about 2% of edits end with the other of two concurrent writes winning (see [the results doc](docs/05-sync-benchmarks.md)).
- Real latency on a deployment has not been measured yet.
- Database policies are tested against PGlite, not a hosted Supabase project; [docs/04-database-setup.md](docs/04-database-setup.md) lists the manual checks.
<!-- TODO: other known limitations, once documented in the repo. -->

## Where to go next

Start with [docs/02-architecture.md](docs/02-architecture.md), then the [docs index](docs/README.md): using VisioSpace, security and privacy, database setup, sync benchmarks.

## Data, authors and license

- Data: no external datasets. The sample board uses fictional notes from 3 interviews.
- Built by Dhruv Sharma with Akhil-00001, HIMU_BUTOLA, Jatin Kukkar and NewUsername (by commit author name; see the git history for who built what). <!-- TODO: who built what, per contributor. -->
- VisioSpace is a student project. It's free and non-commercial. License: [MIT](LICENSE).
