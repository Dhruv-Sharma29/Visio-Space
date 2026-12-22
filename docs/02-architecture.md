# Architecture: how sync works

This doc answers how edits travel between teammates, where they are stored, and what changed from the previous sync design.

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
- Code: [`src/sync/boardSync.ts`](../src/sync/boardSync.ts) (engine), [`src/sync/boardPersistence.ts`](../src/sync/boardPersistence.ts) (storage), [`src/services/realtimeService.ts`](../src/services/realtimeService.ts) (transport).

Measured results: [05-sync-benchmarks.md](05-sync-benchmarks.md).

## Tech stack

React 19, TypeScript, Vite, Konva, Zustand, Yjs, Supabase (Postgres, Auth, Realtime), jsPDF, Oxlint, PGlite for database tests.
