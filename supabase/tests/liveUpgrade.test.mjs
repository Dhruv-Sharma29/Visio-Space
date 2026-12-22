import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
const root = new URL('../', import.meta.url);
test('live-project migration order applies cleanly on a pre-20261022 database', async () => {
  const src = await readFile(new URL('tests/bootstrap.test.mjs', root), 'utf8');
  const setup = src.match(/await db\.exec\(`([\s\S]*?)`\);\n  return db;/)[1];
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(setup);
  const boot = await readFile(new URL('bootstrap.sql', root), 'utf8');
  const cut = boot.indexOf('-- Included source: supabase/migrations/20261022_fix_board_sharing_permissions.sql');
  assert.ok(cut > 0);
  await db.exec(boot.slice(0, cut) + "\ncommit;\n");
  for (const m of ['20261022_fix_board_sharing_permissions.sql', '20261222_realtime_authorization_and_sync.sql', '20261223_privacy_analytics_feedback.sql', '20261224_revoke_unneeded_rpc.sql', '20261225_drop_unused_mentions.sql']) {
    await db.exec(await readFile(new URL('migrations/' + m, root), 'utf8'));
  }
  const fns = (await db.query("select string_agg(proname, ',' order by proname) f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'")).rows[0].f;
  for (const f of ['can_manage_board', 'can_read_board', 'can_edit_board', 'prune_board_updates', 'delete_my_account', 'pilot_metrics']) assert.ok(fns.includes(f), f);
  await db.close();
});
