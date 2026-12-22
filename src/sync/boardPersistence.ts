import * as Y from 'yjs';
import { supabase } from '../lib/supabase';
import { boardService } from '../services/boardService';
import { fromBase64, toBase64, type SyncPersistence } from './boardSync';

const PAGE = 1000;
// Fold the log into a snapshot once a board has this many stored updates.
const COMPACT_AFTER = 50;

function isCloudBoard(boardId: string): boolean {
  return Boolean(supabase) && !boardId.startsWith('board-');
}

/**
 * Cloud boards: boards.ydoc snapshot + board_updates log (append-only).
 * boards.state is still written as plain JSON for the dashboard, search and
 * exports; it is a cache, never read back once a board has a document.
 * Local boards keep their JSON in localStorage and are re-seeded on open.
 */
export function createBoardPersistence(boardId: string): SyncPersistence {
  if (!isCloudBoard(boardId) || !supabase) {
    return {
      load: async () => [],
      append: async (_update, elements) => boardService.saveBoardState(boardId, elements),
    };
  }
  const db = supabase;
  let loadedSeq = 0;
  let loadedCount = 0;

  return {
    async load() {
      const { data: board, error } = await db.from('boards').select('ydoc, ydoc_seq').eq('id', boardId).single();
      if (error) throw new Error(error.message);
      const updates: Uint8Array[] = board?.ydoc ? [fromBase64(board.ydoc)] : [];
      let after = Number(board?.ydoc_seq ?? 0);
      const rows: Array<{ id: number; at: number }> = [];
      for (;;) {
        const { data, error: pageError } = await db.from('board_updates')
          .select('id, update, created_at').eq('board_id', boardId).gt('id', after).order('id').limit(PAGE);
        if (pageError) throw new Error(pageError.message);
        for (const row of data ?? []) {
          updates.push(fromBase64(row.update));
          after = Number(row.id);
          rows.push({ id: after, at: Date.parse(row.created_at) });
        }
        if (!data || data.length < PAGE) break;
      }
      // Identity ids are handed out before commit, so a lower id can become
      // visible after a higher one. A snapshot covering "everything up to id N"
      // may only include rows older than any insert that could still be in
      // flight: rows 30 s older than the newest one read (server timestamps).
      const newest = Math.max(0, ...rows.map(r => r.at));
      const firstUnsettled = rows.findIndex(r => r.at >= newest - 30_000);
      const settled = rows.slice(0, firstUnsettled);
      loadedSeq = settled.length ? settled[settled.length - 1].id : 0;
      loadedCount = settled.length;
      return updates;
    },

    async append(update, elements) {
      const { error } = await db.from('board_updates').insert({ board_id: boardId, update: toBase64(update) });
      if (error) throw new Error(error.message);
      await boardService.saveBoardState(boardId, elements);
    },

    async compact(doc: Y.Doc) {
      if (loadedCount < COMPACT_AFTER) return;
      // The doc already holds every update up to loadedSeq (and possibly more,
      // which is harmless: applying an update twice changes nothing).
      const { data, error } = await db.from('boards')
        .update({ ydoc: toBase64(Y.encodeStateAsUpdate(doc)), ydoc_seq: loadedSeq })
        .eq('id', boardId).lt('ydoc_seq', loadedSeq).select('id');
      if (error) throw new Error(error.message);
      if (data?.length) await db.rpc('prune_board_updates', { target_board_id: boardId });
    },
  };
}
