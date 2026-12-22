import { supabase } from '../lib/supabase.ts';

const LOCAL_PREFIX = 'visiospace_';
const LOCAL_BOARD_DATA_PREFIX = 'visiospace_board_data_';

/** Everything this browser keeps for VisioSpace (local boards, settings, caches). */
function localData(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(LOCAL_PREFIX)) continue;
    const raw = localStorage.getItem(key);
    try {
      out[key] = raw === null ? null : JSON.parse(raw);
    } catch {
      out[key] = raw;
    }
  }
  return out;
}

function download(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function must<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

export const accountService = {
  /**
   * Downloads a JSON file with the user's profile, the boards they created and
   * their comments, plus whatever this browser stores locally. Signed-out and
   * local-mode users get the local part only.
   */
  async downloadMyData(userId?: string | null): Promise<void> {
    const exported: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      local: localData(),
    };
    if (supabase && userId) {
      const [profile, boards, comments] = await Promise.all([
        must(supabase.from('profiles').select('*').eq('id', userId).maybeSingle()),
        must(supabase.from('boards').select('id, title, state, created_at, updated_at').eq('created_by', userId)),
        must(supabase.from('comments').select('*').eq('author_id', userId)),
      ]);
      Object.assign(exported, { userId, profile, boards, comments });
    }
    download(`visiospace-data-${new Date().toISOString().slice(0, 10)}.json`, exported);
  },

  /**
   * Permanently deletes the signed-in account: boards the user created (with
   * everything on them), their comments, notifications, memberships, profile
   * and login. Boards owned by others stay. Signs out afterwards.
   */
  async deleteMyAccount(userId: string): Promise<void> {
    if (!supabase) throw new Error('Account deletion needs a cloud account.');
    const boards = await must(supabase.from('boards').select('id').eq('created_by', userId));
    await must(supabase.rpc('delete_my_account'));
    for (const board of boards ?? []) localStorage.removeItem(`${LOCAL_BOARD_DATA_PREFIX}${board.id}`);
    // The server session died with the user, so only clear this browser's copy.
    await supabase.auth.signOut({ scope: 'local' });
  },
};
