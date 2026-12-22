// Headless sync harness: the old whole-board broadcast vs the Yjs BoardSync.
// Run: npm run bench:sync   (optional flags: --clients=4 --ops=100 --seed=42 --latMin=20 --latMax=120 --loss=5)
// Everything runs on a simulated clock (node:test mock timers), so results are
// deterministic for a given seed; all runs finish in a few seconds.
import { mock } from 'node:test';
import { writeFileSync } from 'node:fs';
import { createStore } from 'zustand/vanilla';
import { BoardSync, toBase64, type SyncMessage, type SyncPersistence } from '../src/sync/boardSync.ts';
import * as Y from 'yjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const num = (k: string, d: number) => (args[k] !== undefined ? Number(args[k]) : d);
const CLIENTS = num('clients', 4);
const OPS = num('ops', 100);           // user edits per client
const SEED = num('seed', 42);
const LAT_MIN = num('latMin', 20);
const LAT_MAX = num('latMax', 120);
const LOSSY = num('loss', 5);          // loss % for the separate lossy runs
const SIZES = [100, 1000, 5000];
const GAP_MIN = 50, GAP_MAX = 500;     // ms between a client's edits
const DRAG_STEPS = 5, DRAG_STEP_MS = 16;
const CONTEST_MS = 300;                // two clients touching one card this close = contested
const OLD_THROTTLE_MS = 150;           // realtimeService.boardSyncThrottleMs

mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_700_000_000_000 });

type Card = {
  id: string; x: number; y: number; width: number; height: number; color: string;
  title: string; body: string; eyebrow: string; zIndex: number; rotation: number;
  createdAt: string; updatedAt: string;
};
type Field = 'x' | 'y' | 'title';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function uuid(rand: () => number): string {
  const hex = () => Math.floor(rand() * 16).toString(16);
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, hex);
}

const ISO = '2026-12-22T10:00:00.000Z';
function makeCard(id: string, i: number): Card {
  return {
    id, x: (i % 100) * 220, y: Math.floor(i / 100) * 160, width: 200, height: 140, color: 'yellow',
    title: `Card ${i}`, body: 'A short sticky note body, about one sentence long.', eyebrow: 'IDEA',
    zIndex: i, rotation: 0, createdAt: ISO, updatedAt: ISO,
  };
}

// ── Virtual network: per-receiver latency, FIFO per link (like one websocket), optional loss ──
type Net = ReturnType<typeof makeNet>;
function makeNet(rand: () => number, lossPct: number) {
  const inboxes: Array<((m: unknown) => void) | undefined> = [];
  const lastArrival = new Map<string, number>();
  const net = {
    inboxes, loss: lossPct, msgs: 0, bytes: 0,
    send(from: number, message: unknown, bytes: number) {
      net.msgs++;
      net.bytes += bytes;
      for (let to = 0; to < CLIENTS; to++) {
        if (to === from || rand() * 100 < net.loss) continue;
        const link = `${from}>${to}`;
        const at = Math.max(Date.now() + LAT_MIN + rand() * (LAT_MAX - LAT_MIN), lastArrival.get(link) ?? 0);
        lastArrival.set(link, at);
        setTimeout(() => inboxes[to]?.(message), at - Date.now());
      }
    },
  };
  return net;
}

interface Client {
  cards(): Card[];
  update(fn: (cards: Card[]) => Card[]): void;
}

// ── OLD: whole-board broadcast (dce6904 realtimeService + applyRemoteBoardUpdate + App.tsx effect) ──
const jsonLen = new WeakMap<Card, number>();
const cardLen = (c: Card) => {
  let n = jsonLen.get(c);
  if (n === undefined) jsonLen.set(c, (n = JSON.stringify(c).length));
  return n;
};
const EMPTY = { shapes: [], connectors: [], clusters: [], textItems: [], voteDots: [], images: [] };
type OldMessage = { senderId: string; state: { cards: Card[] } & typeof EMPTY; timestamp: number };

function oldClient(id: number, net: Net, initial: Card[]): Client {
  const senderId = `user-${id}`;
  let cards = initial;
  let lastBroadcast = 0;
  // App.tsx: an effect on [cards, shapes, ...] calls broadcastBoardUpdate after every change,
  // local or remote. broadcastBoardUpdate drops the send if < 150 ms since the last one (leading edge).
  const effect = () => {
    const now = Date.now();
    if (now - lastBroadcast < OLD_THROTTLE_MS) return;
    lastBroadcast = now;
    const message: OldMessage = { senderId, state: { cards, ...EMPTY }, timestamp: now };
    // Exact JSON size without stringifying 5k cards each time: wrapper + cards + commas.
    const wrapper = JSON.stringify({ ...message, state: { ...message.state, cards: [] } }).length;
    const bytes = wrapper + cards.reduce((s, c) => s + cardLen(c), 0) + Math.max(0, cards.length - 1);
    net.send(id, message, bytes);
  };
  net.inboxes[id] = m => {
    const message = m as OldMessage;
    if (message.senderId === senderId) return;
    // applyRemoteBoardUpdate: replace arrays with the remote ones (nobody is in an editor here).
    cards = message.state.cards.map(c => c);
    effect();
  };
  return { cards: () => cards, update(fn) { cards = fn(cards); effect(); } };
}

// ── NEW: Yjs BoardSync ──
type State = { cards: Card[]; editingCardId: string | null; [k: string]: unknown };

async function yjsClients(net: Net, initial: Card[]) {
  const log: Uint8Array[] = [];
  const persistence: SyncPersistence = { load: async () => [...log], append: async u => { log.push(u); } };
  const clients: Array<Client & { sync: BoardSync }> = [];
  for (let id = 0; id < CLIENTS; id++) {
    const store = createStore<State>(() => ({ cards: id === 0 ? initial : [], editingCardId: null }));
    const transport = {
      send(m: SyncMessage) { net.send(id, m, JSON.stringify(m).length); },
      onMessage(fn: (m: SyncMessage) => void) { net.inboxes[id] = fn as (m: unknown) => void; return () => {}; },
    };
    const sync = new BoardSync(store as never, transport, persistence, { canEdit: () => true });
    sync.doc.clientID = 1000 + id; // deterministic conflict winners for a given seed
    await sync.start();
    if (id === 0) await sync.flush();
    clients.push({
      sync,
      cards: () => store.getState().cards,
      update(fn) { store.setState(st => ({ cards: fn(st.cards) })); },
    });
  }
  return clients;
}

// ── Clock ──
async function advance(ms: number) {
  for (let i = 0; i < ms; i++) {
    mock.timers.tick(1);
    if (i % 5 === 0) await new Promise(r => setImmediate(r));
  }
  await new Promise(r => setImmediate(r));
}

// ── One run ──
type Result = {
  sync: string; size: number; loss: number; edits: number; keys: number; lost: number;
  contestedKeys: number; lostUncontested: number; converged: boolean; bytesPerEdit: number;
  msgsPerEdit: number; idleMsgs: number;
};

async function run(kind: 'old' | 'yjs', size: number, loss: number): Promise<Result> {
  const rand = mulberry32(SEED * 7919 + size + loss);
  const netRand = mulberry32(SEED * 104729 + size + loss);
  const net = makeNet(netRand, 0); // setup over a reliable link
  const initial = Array.from({ length: size }, (_, i) => makeCard(uuid(rand), i));

  const clients: Client[] = kind === 'old'
    ? Array.from({ length: CLIENTS }, (_, id) => oldClient(id, net, initial))
    : await yjsClients(net, initial);
  await advance(1000);
  net.msgs = 0; net.bytes = 0; net.loss = loss;

  // Ground truth: every write in real (virtual-clock) order.
  const truth = new Map<string, { deleted: boolean; fields: Partial<Record<Field, unknown>> }>();
  const lastTouch = new Map<string, { client: number; t: number }>();
  const contested = new Set<string>();
  const touch = (client: number, id: string) => {
    const prev = lastTouch.get(id);
    const t = Date.now();
    if (prev && prev.client !== client && t - prev.t < CONTEST_MS) contested.add(id);
    lastTouch.set(id, { client, t });
  };
  const write = (client: number, id: string, patch: Partial<Card>) => {
    if (!clients[client].cards().some(c => c.id === id)) return; // gone from this client's screen mid-drag
    touch(client, id);
    const entry = truth.get(id) ?? { deleted: false, fields: {} };
    truth.set(id, entry);
    if (entry.deleted) return; // editing a card someone already deleted changes nothing
    for (const f of ['x', 'y', 'title'] as Field[]) if (f in patch) entry.fields[f] = patch[f];
    clients[client].update(cs => cs.map(c => (c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c)));
  };

  let edits = 0;
  let seq = 0;
  let running = CLIENTS;
  const opsLeft = Array(CLIENTS).fill(OPS);
  const step = (client: number) => {
    if (opsLeft[client]-- === 0) { running--; return; }
    edits++;
    const local = clients[client].cards();
    const target = local[Math.floor(rand() * local.length)];
    const r = rand();
    if (!target || r >= 0.9 && r < 0.97) {
      const id = uuid(rand);
      touch(client, id);
      truth.set(id, { deleted: false, fields: {} });
      clients[client].update(cs => [...cs, makeCard(id, size + ++seq)]);
    } else if (r < 0.55) {
      // A drag: several position writes 16 ms apart; only the last one should stick.
      for (let s = 1; s <= DRAG_STEPS; s++) {
        setTimeout(() => { const v = ++seq; write(client, target.id, { x: v, y: -v }); }, (s - 1) * DRAG_STEP_MS);
      }
    } else if (r < 0.9) {
      write(client, target.id, { title: `client ${client} edit ${++seq}` });
    } else {
      touch(client, target.id);
      const entry = truth.get(target.id) ?? { deleted: false, fields: {} };
      entry.deleted = true;
      truth.set(target.id, entry);
      clients[client].update(cs => cs.filter(c => c.id !== target.id));
    }
    setTimeout(() => step(client), GAP_MIN + rand() * (GAP_MAX - GAP_MIN));
  };
  for (let c = 0; c < CLIENTS; c++) setTimeout(() => step(c), rand() * GAP_MAX);
  while (running > 0) await advance(100);

  await advance(1000); // let in-flight messages and trailing sends land
  const before = net.msgs;
  await advance(2000);
  const idleMsgs = net.msgs - before;
  const sentMsgs = before, sentBytes = net.bytes;

  if (kind === 'yjs') {
    for (const c of clients) await (c as Client & { sync: BoardSync }).sync.flush();
    if (loss > 0) {
      // Simulated reconnect: each client re-sends its state vector over a reliable link.
      net.loss = 0;
      clients.forEach((c, id) => {
        const m: SyncMessage = { kind: 'request', sv: toBase64(Y.encodeStateVector((c as Client & { sync: BoardSync }).sync.doc)) };
        net.send(id, m, 0);
      });
    }
    await advance(1000);
  }

  // Score each client's final board against the ground truth; report the worst client.
  let keys = 0, contestedKeys = 0, lost = 0, lostUncontested = 0;
  for (const c of clients) {
    const board = new Map(c.cards().map(card => [card.id, card]));
    let k = 0, ck = 0, l = 0, lu = 0;
    for (const [id, entry] of truth) {
      const checks: boolean[] = [board.has(id) === !entry.deleted];
      if (!entry.deleted && board.has(id)) {
        for (const [f, v] of Object.entries(entry.fields)) checks.push(board.get(id)![f as Field] === v);
      } else if (!entry.deleted) {
        for (const _f of Object.keys(entry.fields)) checks.push(false);
      }
      const isContested = contested.has(id);
      for (const ok of checks) {
        k++;
        if (isContested) ck++;
        if (!ok) { l++; if (!isContested) lu++; }
      }
    }
    keys = k; contestedKeys = ck;
    if (l > lost) lost = l;
    if (lu > lostUncontested) lostUncontested = lu;
  }
  const norm = (cs: Card[]) => JSON.stringify([...cs].sort((a, b) => a.id.localeCompare(b.id)));
  const first = norm(clients[0].cards());
  const converged = clients.every(c => norm(c.cards()) === first);

  if (kind === 'yjs') for (const c of clients) await (c as Client & { sync: BoardSync }).sync.stop();
  for (let i = 0; i < CLIENTS; i++) net.inboxes[i] = undefined;

  return {
    sync: kind === 'old' ? 'old (whole board)' : 'new (Yjs)', size, loss, edits, keys, lost, contestedKeys,
    lostUncontested, converged, bytesPerEdit: Math.round(sentBytes / edits), msgsPerEdit: sentMsgs / edits, idleMsgs,
  };
}

const started = performance.now();
const results: Result[] = [];
for (const size of SIZES) {
  for (const kind of ['old', 'yjs'] as const) results.push(await run(kind, size, 0));
}
for (const kind of ['old', 'yjs'] as const) results.push(await run(kind, 1000, LOSSY));
mock.timers.reset();
const seconds = ((performance.now() - started) / 1000).toFixed(1);

const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
const fmtBytes = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`);
const table = [
  '| Sync | Cards | Loss | Edits | Lost (all keys) | Lost (uncontested) | Converged | Bytes / edit | Msgs / edit | Msgs in 2 s idle |',
  '|---|---:|---:|---:|---:|---:|:---:|---:|---:|---:|',
  ...results.map(r =>
    `| ${r.sync} | ${r.size.toLocaleString('en-US')} | ${r.loss}% | ${r.edits} | ${r.lost}/${r.keys} (${pct(r.lost, r.keys)}) | ` +
    `${r.lostUncontested}/${r.keys - r.contestedKeys} (${pct(r.lostUncontested, r.keys - r.contestedKeys)}) | ` +
    `${r.converged ? 'yes' : 'no'} | ${fmtBytes(r.bytesPerEdit)} | ${r.msgsPerEdit.toFixed(2)} | ${r.idleMsgs} |`),
].join('\n');

console.log(table);
console.log(`\n${results.length} runs in ${seconds} s (seed ${SEED}, ${CLIENTS} clients, ${OPS} edits each)`);

const doc = `# Sync results: whole-board broadcast vs Yjs

This doc answers how often the old and the new sync lose edits, whether every client ends with the same board, and how much data each edit sends.

Generated by \`npm run bench:sync\` (bench/syncHarness.mts). Seed ${SEED}, ${CLIENTS} clients, ${OPS} edits per client,
latency ${LAT_MIN}–${LAT_MAX} ms per message, ${results.length} runs in ${seconds} s of wall time.

${table}

## How to rerun

\`\`\`sh
npm run bench:sync
# or with other settings
node --experimental-strip-types bench/syncHarness.mts --clients=6 --ops=200 --seed=7 --latMin=50 --latMax=300 --loss=10
\`\`\`

The run is deterministic for a given seed: it uses a seeded PRNG and Node's mock timers as the clock.
This file is overwritten on every run.

## Method

- **Clients.** ${CLIENTS} clients share one board of N cards. "New" is the real \`BoardSync\` from
  \`src/sync/boardSync.ts\` bound to a \`zustand/vanilla\` store, with default timings (40 ms trailing send batch,
  800 ms persist batch). "Old" re-implements the sync removed in this branch (\`dce6904\`): on every change of the board
  arrays (local or remote) the client broadcasts the whole board JSON, with a leading-edge 150 ms throttle (a send within
  150 ms of the previous one is dropped, with no trailing send); a received board replaces the local arrays, which
  triggers the broadcast effect again.
- **Network.** Each message reaches every other client after a uniform random ${LAT_MIN}–${LAT_MAX} ms delay, in order per
  sender→receiver link (like one websocket). In the lossy runs each delivery is dropped independently with probability
  ${LOSSY}%. Bytes are the JSON size of each sent message counted once per send (the Supabase broadcast fan-out and its
  envelope are not counted, for either sync).
- **Edits.** Each client makes ${OPS} edits, ${GAP_MIN}–${GAP_MAX} ms apart, on cards it can currently see: 55% drags
  (${DRAG_STEPS} position writes ${DRAG_STEP_MS} ms apart), 35% retitles, 7% adds, 3% deletes. One drag counts as one edit.
- **Lost-update rate.** The harness records every write in real (simulated-clock) order and applies it to a ground-truth
  board; an edit of a card the ground truth has already deleted is a no-op. Each card that was touched gives one key
  "exists / doesn't exist" plus one key per field written (x, y, title), whose expected value is the last write to that
  card/field by any client. A key is lost if a client's final board disagrees. The table shows the worst client.
  A card is **contested** if two different clients touched it within ${CONTEST_MS} ms of each other (either could
  legitimately win when both write the same field). "Lost (uncontested)" excludes contested cards: for a correct sync
  with no message loss it should be 0. With message loss, a client that missed an update and then writes the same field
  makes a causally concurrent write; the CRDT picks one winner on every client, which may not be the later one in real
  time, so the lossy Yjs row is above 0 while all clients still converge.
- **Convergence.** All clients' final card lists (sorted by id) are byte-identical.
- **Idle messages.** After the last edit the clock runs 1 s to let in-flight messages land, then messages sent in the
  next 2 s are counted. For Yjs, \`flush()\` is called after that window and before scoring; in the lossy Yjs run each
  client then sends one state-vector \`request\` over a reliable link, as the app does when a Realtime channel
  re-subscribes after a dropped connection.

## Caveats

- Simulated network and clock in Node, not real browsers or Supabase Realtime. No CPU, rendering, rate-limit
  or payload-size limits are modelled (Supabase broadcast caps payloads, which the old sync would hit on large boards).
- Nobody is in a card editor during the run, so the "keep the card being edited" rule of both syncs is not exercised.
- The old client is a faithful re-implementation, not the original React code; React batching of several messages
  arriving in one tick is not modelled (each message triggers its own effect run).
- With message loss, Yjs losses come from stale whole-card writes: a client that missed an update to a card later
  edits that card and writes its whole stale copy, which reverts the field it missed. The reconnect \`request\` brings
  back missing updates but cannot undo those later overwrites. \`BoardSync\` only asks peers for missed updates on
  start, so a dropped broadcast mid-session stays missing until the next reload or reconnect.
- The old sync's echo is stochastic: a received board re-triggers a broadcast only if the receiver hasn't sent in
  the last 150 ms, so the ping-pong sometimes dies out and sometimes keeps going after edits stop.
- Yjs doc client IDs are fixed per client so conflict winners are reproducible.
- Real end-to-end latency (p50/p95 from edit to peer render) in browsers still has to be measured on the deployment.
`;
writeFileSync(new URL('../docs/05-sync-benchmarks.md', import.meta.url), doc);
console.log('wrote docs/05-sync-benchmarks.md');
