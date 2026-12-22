import { supabase } from '../lib/supabase.ts';

/** Event types allowed by the `public.events` check constraint. */
export type AnalyticsEvent =
  | 'board_created'
  | 'collaborator_joined'
  | 'notes_imported'
  | 'cluster_created'
  | 'vote_cast'
  | 'summary_exported'
  | 'feedback_sent';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let openBoardId: string | null = null;

/** The board on screen, used when a caller doesn't pass one. */
export function setAnalyticsBoard(boardId: string | null): void {
  openBoardId = boardId;
}

/**
 * Records that something happened: event type, board ID, user and time only,
 * never board content. Fire-and-forget: never throws, never blocks, and does
 * nothing in local mode or for signed-out visitors.
 */
export function track(type: AnalyticsEvent, boardId: string | null | undefined = openBoardId): void {
  const client = supabase;
  if (!client) return;
  void (async () => {
    try {
      const { data } = await client.auth.getSession();
      if (!data.session) return;
      await client.from('events').insert({ type, board_id: boardId && UUID.test(boardId) ? boardId : null });
    } catch {
      // Analytics must never break the app.
    }
  })();
}
