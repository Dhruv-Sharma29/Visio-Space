import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from 'zustand/vanilla';
import * as Y from 'yjs';
import { BoardSync, fromBase64, toBase64, type SyncMessage, type SyncPersistence, type SyncTransport } from '../src/sync/boardSync.ts';

type Card = { id: string; title: string; x: number };
type State = { cards: Card[]; editingCardId: string | null; [k: string]: unknown };

// An in-memory "room": every message reaches every other client.
function room() {
  const listeners = new Set<{ owner: object; fn: (m: SyncMessage) => void }>();
  const log: Uint8Array[] = [];
  let bytes = 0;
  const transport = (owner: object): SyncTransport => ({
    send(m) {
      bytes += JSON.stringify(m).length;
      for (const l of listeners) if (l.owner !== owner) l.fn(m);
    },
    onMessage(fn) {
      const entry = { owner, fn };
      listeners.add(entry);
      return () => listeners.delete(entry);
    },
  });
  const persistence: SyncPersistence = {
    load: async () => [...log],
    append: async u => { log.push(u); },
  };
  return { transport, persistence, log, bytes: () => bytes };
}

async function client(r: ReturnType<typeof room>, initial: Card[] = [], canEdit = true) {
  const store = createStore<State>(() => ({ cards: initial, editingCardId: null }));
  const owner = {};
  const sync = new BoardSync(store as never, r.transport(owner), r.persistence, {
    canEdit: () => canEdit, sendDelayMs: 1, persistDelayMs: 1,
  });
  await sync.start();
  return { store, sync, cards: () => [...store.getState().cards].sort((a, b) => a.id.localeCompare(b.id)) };
}

const tick = () => new Promise(r => setTimeout(r, 10));
const edit = (s: { store: ReturnType<typeof createStore<State>> }, id: string, patch: Partial<Card>) =>
  s.store.setState(st => ({ cards: st.cards.map(c => (c.id === id ? { ...c, ...patch } : c)) }));
const add = (s: { store: ReturnType<typeof createStore<State>> }, card: Card) =>
  s.store.setState(st => ({ cards: [...st.cards, card] }));

test('base64 round-trips binary updates of any size', () => {
  const bytes = new Uint8Array(100_000).map((_, i) => (i * 31) % 256);
  assert.deepEqual(fromBase64(toBase64(bytes)), bytes);
});

test('concurrent edits to different cards both survive on every client', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }, { id: '2', title: 'two', x: 0 }]);
  await a.sync.flush();
  const b = await client(r);
  await tick();
  assert.deepEqual(b.cards(), a.cards());

  // Both edit before either sees the other's change.
  edit(a, '1', { title: 'A edited one' });
  edit(b, '2', { title: 'B edited two' });
  add(b, { id: '3', title: 'B added three', x: 5 });
  await tick();

  const expected = [
    { id: '1', title: 'A edited one', x: 0 },
    { id: '2', title: 'B edited two', x: 0 },
    { id: '3', title: 'B added three', x: 5 },
  ];
  assert.deepEqual(a.cards(), expected);
  assert.deepEqual(b.cards(), expected);
});

test('concurrent edits to the same card converge to one version', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'start', x: 0 }]);
  await a.sync.flush();
  const b = await client(r);
  await tick();
  // Deliver nothing between the two edits: same tick.
  edit(a, '1', { title: 'from A' });
  edit(b, '1', { title: 'from B' });
  await tick();
  assert.deepEqual(a.cards(), b.cards());
  assert.ok(['from A', 'from B'].includes(a.cards()[0].title));
});

test('remote changes do not echo back', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }]);
  await a.sync.flush();
  const b = await client(r);
  await tick();
  edit(a, '1', { x: 10 });
  await tick();
  assert.equal(b.cards()[0].x, 10);
  const before = r.bytes();
  await tick();
  await tick();
  assert.equal(r.bytes(), before, 'idle clients send nothing');
});

test('the last edit of a fast burst reaches peers', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'drag', x: 0 }]);
  await a.sync.flush();
  const b = await client(r);
  await tick();
  for (let x = 1; x <= 50; x++) edit(a, '1', { x });
  await tick();
  assert.equal(b.cards()[0].x, 50);
});

test('undo only undoes my own changes', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }, { id: '2', title: 'two', x: 0 }]);
  await a.sync.flush();
  const b = await client(r);
  await tick();
  edit(a, '1', { title: 'mine' });
  await tick();
  edit(b, '2', { title: 'theirs' });
  await tick();
  assert.equal(a.sync.undo(), true);
  await tick();
  assert.deepEqual(a.cards().map(c => c.title), ['one', 'theirs']);
  assert.deepEqual(b.cards().map(c => c.title), ['one', 'theirs']);
  assert.equal(a.sync.redo(), true);
  await tick();
  assert.deepEqual(b.cards().map(c => c.title), ['mine', 'theirs']);
  // B never made a change of its own on card 1, so it can't undo A's.
  assert.equal(b.sync.undo(), true);
  await tick();
  assert.deepEqual(a.cards().map(c => c.title), ['mine', 'two']);
});

test('viewers receive edits but never write', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }]);
  await a.sync.flush();
  const viewer = await client(r, [], false);
  await tick();
  assert.equal(viewer.cards()[0].title, 'one');
  const before = r.log.length;
  edit(viewer, '1', { title: 'viewer edit' });
  await tick();
  assert.equal(r.log.length, before);
  assert.equal(a.cards()[0].title, 'one');
});

test('a reopened board loads from the stored log, not stale JSON', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }]);
  edit(a, '1', { title: 'saved edit' });
  await a.sync.stop();
  const reopened = await client(r, [{ id: '1', title: 'stale json', x: 0 }]);
  assert.equal(reopened.cards()[0].title, 'saved edit');
});

test('a late joiner gets unsaved edits from peers', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }]);
  await a.sync.flush();
  // Storage goes down: the next edit is only in A's memory.
  r.persistence.append = async () => { throw new Error('offline'); };
  edit(a, '1', { title: 'unsaved' });
  await tick();
  const late = await client(r);
  await tick();
  assert.equal(late.cards()[0].title, 'unsaved');
  await a.sync.stop().catch(() => {});
});

test('failed saves are retried, not dropped', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }]);
  await a.sync.flush();
  const append = r.persistence.append;
  let failures = 0;
  r.persistence.append = async (u, e) => {
    if (failures++ === 0) throw new Error('network');
    return append(u, e);
  };
  edit(a, '1', { title: 'kept' });
  await tick();
  await a.sync.flush();
  const doc = new Y.Doc();
  for (const u of r.log) Y.applyUpdate(doc, u);
  assert.equal((doc.getMap('cards').get('1') as Y.Map<unknown>).get('title'), 'kept');
});

test('the card being edited keeps its local text when a remote change arrives', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }]);
  await a.sync.flush();
  const b = await client(r);
  await tick();
  b.store.setState({ editingCardId: '1' });
  edit(a, '1', { title: 'remote' });
  await tick();
  assert.equal(b.cards()[0].title, 'one');
});

test('a move and a retitle of the same card both survive', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }]);
  await a.sync.flush();
  const b = await client(r);
  await tick();
  edit(a, '1', { x: 99 });
  edit(b, '1', { title: 'renamed' });
  await tick();
  assert.deepEqual(a.cards(), [{ id: '1', title: 'renamed', x: 99 }]);
  assert.deepEqual(b.cards(), a.cards());
});

test('saving a card opened before a teammate moved it keeps the move', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }]);
  await a.sync.flush();
  const b = await client(r);
  await tick();
  b.store.setState({ editingCardId: '1' });   // B opens the editor
  edit(a, '1', { x: 42 });                     // A moves the card meanwhile
  await tick();
  edit(b, '1', { title: 'typed in editor' }); // B saves its (stale-position) copy
  b.store.setState({ editingCardId: null });
  await tick();
  assert.deepEqual(a.cards(), [{ id: '1', title: 'typed in editor', x: 42 }]);
  assert.deepEqual(b.cards(), a.cards());
});

test('a reconnect re-requests updates missed while offline', async () => {
  const r = room();
  const a = await client(r, [{ id: '1', title: 'one', x: 0 }]);
  await a.sync.flush();
  // B's transport can be cut and restored.
  const store = createStore<State>(() => ({ cards: [], editingCardId: null }));
  const inner = r.transport({});
  let online = true;
  let reconnect = () => {};
  const sync = new BoardSync(store as never, {
    send: m => { if (online) inner.send(m); },
    onMessage: fn => inner.onMessage(m => { if (online) fn(m); }),
    onReconnect: fn => { reconnect = fn; return () => {}; },
  }, r.persistence, { canEdit: () => true, sendDelayMs: 1, persistDelayMs: 1 });
  await sync.start();
  online = false;
  edit(a, '1', { title: 'while B was offline' });
  await tick();
  assert.equal(store.getState().cards[0].title, 'one');
  online = true;
  reconnect();
  await tick();
  assert.equal(store.getState().cards[0].title, 'while B was offline');
});
