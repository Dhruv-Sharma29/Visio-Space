# VisioSpace

[![CI](https://github.com/Dhruv-Sharma29/Visio-Space/actions/workflows/ci.yml/badge.svg)](https://github.com/Dhruv-Sharma29/Visio-Space/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6)
![React](https://img.shields.io/badge/React-19-149eca)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**A free, open-source collaborative whiteboard for student project teams turning user-interview notes into a problem statement, with conflict-free real-time sync and permissions enforced and tested in the database.**

Status: the synthesis flow, sync and database security are built and tested; not deployed yet, and the pilot has not run. 63 tests pass in `npm run release:check`, which CI runs on every push (see the badge). <!-- TODO: live demo link once deployed. -->

- **What it does:** paste your notes, get one card per quote tagged with the interview it came from, group the quotes into themes, vote, and export a one-page synthesis summary for your report or viva.
- **Scope:** an infinite canvas (cards, shapes, connectors, groups, vote dots, comments, version history) that runs locally in the browser, and syncs live between teammates when connected to Supabase.
- **Proof:** unit, sync and database-policy tests, plus a sync benchmark in which the new sync lost 0% of edits where the previous design lost 58–69% ([results](docs/05-sync-benchmarks.md)).

Built with React 19, TypeScript, Vite, Konva, Zustand, Yjs, Supabase (Postgres, Auth, Realtime), jsPDF, Oxlint, PGlite for database tests.

![Two teammates editing the same board](docs/assets/demo-two-editors.gif)

*Two browser tabs on one board, left and right. B drags a quote card and A sees it move live, with B's cursor. Undo is per user: it reverts only your own changes. Recorded in local mode, where tabs sync through the browser; the same sync runs over Supabase Realtime between computers. How it works: [docs/02-architecture.md](docs/02-architecture.md).*

## How it works

```mermaid
flowchart LR
    U["You and your teammates"] --> UI["Canvas UI: cards, groups, votes"]
    subgraph APP["Browser app"]
        UI --> ST["Board store"]
        ST -->|"local change"| YD["Yjs document per board"]
        YD -->|"remote change"| ST
        UI --> SV["Services: accounts, sharing, comments, analytics"]
        UI -->|"export"| EX["Summary PDF or Markdown"]
    end
    subgraph SB["Supabase"]
        AU["Auth"]
        PO["Channel policy"]
        RT["Private realtime channels"]
        DB["Postgres with row-level security"]
    end
    YD -->|"delta"| PO
    PO -->|"editor"| RT
    PO -->|"viewer or stranger"| RJ["Rejected"]
    RT -->|"live update"| TM["Teammate boards"]
    YD -->|"append: editors only"| DB
    DB -->|"open board: snapshot and later updates"| YD
    SV --> AU
    SV --> DB
    YD -.->|"no Supabase settings"| LM["Local mode: browser storage, tab sync"]
```

Edits to different cards, or to different fields of one card (one person moves it while another retitles it), all survive. Two edits to the same field converge to one value on every client. Undo is per user: it reverts only your own changes, never a teammate's. The full system overview (browser app, services, Supabase Auth, Realtime and Postgres, local mode) is in [docs/02-architecture.md](docs/02-architecture.md).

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
- Author: Dhruv Sharma.
- VisioSpace is a student project. It's free and non-commercial. License: [MIT](LICENSE).
