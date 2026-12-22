# VisioSpace docs

| # | Doc | Covers | For |
|---|---|---|---|
| 01 | [Using VisioSpace](01-using-visiospace.md) | The interview-synthesis flow, keyboard shortcuts | Users, recruiters |
| 02 | [Architecture](02-architecture.md) | How sync works, before and after; tech stack | Contributors, recruiters |
| 03 | [Security and privacy](03-security-and-privacy.md) | Database-enforced permissions, their tests, your data | Contributors, users |
| 04 | [Database setup](04-database-setup.md) | Supabase setup, migrations, pilot metrics | Maintainers |
| 05 | [Sync benchmarks](05-sync-benchmarks.md) | Lost edits, convergence and bytes per edit, old vs new sync | Contributors, recruiters |

**Reading order:** 01 → 02 → 05 → 03 → 04.

Outside `docs/`:
- [`supabase/`](../supabase/): `bootstrap.sql`, migrations and the database policy tests.
- [`bench/`](../bench/): the sync harness that writes 05.
- [`tests/`](../tests/): unit and sync tests.
- [`assets/`](assets/): the demo GIF.
