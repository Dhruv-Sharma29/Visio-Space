import * as Y from 'yjs';
import type { BoardState } from '../types/board';

// A board is a Y.Doc with one Y.Map per element type, keyed by element id; each
// element is itself a Y.Map of its fields. Edits to different elements, or to
// different fields of one element (one person moves a card while another
// retitles it), all survive. Two edits to the same field converge on one value.
// ponytail: a field is one value; switch text fields to Y.Text if two people
// typing in the same card at once matters.

export const COLLECTIONS = ['cards', 'shapes', 'connectors', 'clusters', 'textItems', 'voteDots', 'images'] as const;
export type Collection = typeof COLLECTIONS[number];
export type Elements = { [K in Collection]: NonNullable<BoardState[K]> };
type Item = { id: string };

// An element open in an editor keeps its local version until the editor closes.
const EDITING_KEY: Partial<Record<Collection, string>> = {
  cards: 'editingCardId',
  shapes: 'editingShapeId',
  textItems: 'editingTextId',
  clusters: 'editingClusterId',
  connectors: 'editingConnectorId',
};

export interface SyncStore {
  getState(): Record<string, unknown>;
  setState(patch: Record<string, unknown>): void;
  subscribe(listener: (state: Record<string, unknown>) => void): () => void;
}

export type SyncMessage =
  | { kind: 'update'; data: string }   // Yjs update, base64
  | { kind: 'request'; sv: string };    // state vector of a client that just joined

export interface SyncTransport {
  send(message: SyncMessage): void;
  onMessage(listener: (message: SyncMessage) => void): () => void;
  /** Called after the connection drops and comes back: missed updates are re-requested. */
  onReconnect?(listener: () => void): () => void;
}

export interface SyncPersistence {
  /** Stored document updates, oldest first. */
  load(): Promise<Uint8Array[]>;
  /** Store one merged update plus the resulting board as plain JSON. Throws on failure. */
  append(update: Uint8Array, elements: Elements): Promise<void>;
  /** Called once after load with the loaded doc; may fold the log into a snapshot. */
  compact?(doc: Y.Doc): Promise<void>;
}

export type SyncStatus = 'saved' | 'saving' | 'offline';

export interface BoardSyncOptions {
  canEdit: () => boolean;
  onStatus?: (status: SyncStatus) => void;
  sendDelayMs?: number;
  persistDelayMs?: number;
}

const LOCAL = 'local';
const REMOTE = 'remote';
const LOAD = 'load';

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

type ElementMap = Y.Map<unknown>;

export function readElements(doc: Y.Doc): Elements {
  const out = {} as Elements;
  for (const c of COLLECTIONS) {
    (out as Record<Collection, Item[]>)[c] = Array.from(doc.getMap<ElementMap>(c).values(), m => m.toJSON() as Item);
  }
  return out;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return typeof a === 'object' && typeof b === 'object' && a !== null && b !== null
    && JSON.stringify(a) === JSON.stringify(b);
}

export function isDocEmpty(doc: Y.Doc): boolean {
  return COLLECTIONS.every(c => doc.getMap(c).size === 0);
}

export class BoardSync {
  readonly doc = new Y.Doc();
  readonly undoManager: Y.UndoManager;
  // Last element object known to be in the doc, per id: store refs for local
  // writes, fresh objects for elements a remote transaction touched.
  private synced = new Map<Collection, Map<string, Item>>();
  private collectionOf = new Map<unknown, Collection>();
  private lastArrays = new Map<Collection, unknown>();
  private pushingToStore = false;
  private pendingSend: Uint8Array[] = [];
  private pendingPersist: Uint8Array[] = [];
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private persisting: Promise<void> = Promise.resolve();
  private unsubscribers: Array<() => void> = [];
  private stopped = false;
  private store: SyncStore;
  private transport: SyncTransport;
  private persistence: SyncPersistence;
  private options: BoardSyncOptions;

  constructor(store: SyncStore, transport: SyncTransport, persistence: SyncPersistence, options: BoardSyncOptions) {
    this.store = store;
    this.transport = transport;
    this.persistence = persistence;
    this.options = options;
    this.undoManager = new Y.UndoManager(COLLECTIONS.map(c => this.doc.getMap(c)), {
      trackedOrigins: new Set([LOCAL]),
      captureTimeout: 500,
    });
    for (const c of COLLECTIONS) {
      this.synced.set(c, new Map());
      this.collectionOf.set(this.doc.getMap(c), c);
    }

    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE || origin === LOAD) return;
      // Local edits, undo/redo and seeding go to peers and to storage.
      this.pendingSend.push(update);
      this.pendingPersist.push(update);
      this.scheduleSend();
      this.schedulePersist();
    });

    this.doc.on('afterTransaction', (tr: Y.Transaction) => {
      if (tr.origin === LOCAL || tr.changed.size === 0) return;
      this.refreshChanged(tr);
      this.pushToStore();
    });
  }

  /** Load stored updates, seed from the store if the board has none, then go live. */
  async start(): Promise<void> {
    const stored = await this.persistence.load();
    if (this.stopped) return;
    if (stored.length) {
      this.doc.transact(() => {
        for (const u of stored) Y.applyUpdate(this.doc, u, LOAD);
      }, LOAD);
    }

    if (isDocEmpty(this.doc)) {
      // First open of a board saved before the CRDT, or a local board: its JSON
      // is already in the store. Only editors may write it into the shared log.
      if (this.options.canEdit()) this.doc.transact(() => this.writeFromStore(true), 'seed');
      else this.rememberStoreArrays();
    } else {
      this.pushToStore();
    }
    this.undoManager.clear();

    this.unsubscribers.push(
      this.store.subscribe(state => {
        if (this.pushingToStore) return;
        if (this.options.canEdit()) this.doc.transact(() => this.writeFromStore(false, state), LOCAL);
        this.catchUpClosedEditors(state);
      }),
      this.transport.onMessage(message => this.handleMessage(message)),
    );
    // Ask peers for anything not yet stored.
    this.requestMissing();
    if (this.transport.onReconnect) {
      this.unsubscribers.push(this.transport.onReconnect(() => this.requestMissing()));
    }

    if (this.options.canEdit() && this.persistence.compact) {
      this.persistence.compact(this.doc).catch(err => console.warn('[BoardSync] compaction skipped:', err));
    }
  }

  private requestMissing(): void {
    this.transport.send({ kind: 'request', sv: toBase64(Y.encodeStateVector(this.doc)) });
  }

  undo(): boolean {
    if (!this.undoManager.canUndo()) return false;
    this.undoManager.undo();
    return true;
  }

  redo(): boolean {
    if (!this.undoManager.canRedo()) return false;
    this.undoManager.redo();
    return true;
  }

  /** Send and store everything pending now (on leave, or before tests read state). */
  async flush(): Promise<void> {
    this.flushSend();
    await this.flushPersist();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.unsubscribers.forEach(fn => fn());
    this.unsubscribers = [];
    await this.flush();
    this.undoManager.destroy();
    this.doc.destroy();
  }

  private handleMessage(message: SyncMessage): void {
    if (message.kind === 'update') {
      Y.applyUpdate(this.doc, fromBase64(message.data), REMOTE);
    } else if (message.kind === 'request' && this.options.canEdit()) {
      const diff = Y.encodeStateAsUpdate(this.doc, fromBase64(message.sv));
      // An empty diff is two bytes.
      if (diff.length > 2) this.transport.send({ kind: 'update', data: toBase64(diff) });
    }
  }

  private writeFromStore(all: boolean, state = this.store.getState()): void {
    for (const c of COLLECTIONS) {
      const arr = (state[c] as Item[] | undefined) ?? [];
      if (!all && arr === this.lastArrays.get(c)) continue;
      const map = this.doc.getMap<ElementMap>(c);
      const synced = this.synced.get(c)!;
      const next = new Map<string, Item>();
      for (const item of arr) {
        next.set(item.id, item);
        const prev = synced.get(item.id);
        if (!all && prev === item) continue;
        const fields = item as unknown as Record<string, unknown>;
        const existing = map.get(item.id);
        if (!existing) {
          map.set(item.id, new Y.Map(Object.entries(fields).filter(([, v]) => v !== undefined)));
          continue;
        }
        // Write only the fields this client changed, so a stale copy of the
        // other fields never overwrites someone else's edit.
        const before = (prev ?? {}) as Record<string, unknown>;
        for (const key of new Set([...Object.keys(fields), ...Object.keys(before)])) {
          const value = fields[key];
          if (value === undefined) {
            if (existing.has(key)) existing.delete(key);
          } else if (!prev || !sameValue(value, before[key])) {
            existing.set(key, value);
          }
        }
      }
      for (const id of synced.keys()) {
        if (!next.has(id)) map.delete(id);
      }
      this.synced.set(c, next);
      this.lastArrays.set(c, arr);
    }
  }

  // While an element is open in an editor the store keeps its local copy; when
  // the editor closes, show what the shared document holds for it now.
  private openEditors = new Map<Collection, unknown>();

  private catchUpClosedEditors(state: Record<string, unknown>): void {
    let closed = false;
    for (const c of COLLECTIONS) {
      const key = EDITING_KEY[c];
      if (!key) continue;
      const previous = this.openEditors.get(c);
      if (previous && previous !== state[key]) {
        this.refreshElement(c, String(previous));
        closed = true;
      }
      this.openEditors.set(c, state[key]);
    }
    if (closed) this.pushToStore();
  }

  /** Re-read elements a non-local transaction touched into fresh objects. */
  private refreshChanged(tr: Y.Transaction): void {
    for (const [type, keys] of tr.changed) {
      const top = this.collectionOf.get(type);
      if (top) {
        for (const id of keys) if (id) this.refreshElement(top, id);
        continue;
      }
      const parent = this.collectionOf.get(type.parent);
      const id = type._item?.parentSub;
      if (parent && id) this.refreshElement(parent, id);
    }
  }

  private refreshElement(c: Collection, id: string): void {
    const element = this.doc.getMap<ElementMap>(c).get(id);
    const synced = this.synced.get(c)!;
    if (element) synced.set(id, element.toJSON() as Item);
    else synced.delete(id);
  }

  private rememberStoreArrays(): void {
    const state = this.store.getState();
    for (const c of COLLECTIONS) {
      const arr = (state[c] as Item[] | undefined) ?? [];
      this.synced.set(c, new Map(arr.map(i => [i.id, i])));
      this.lastArrays.set(c, arr);
    }
  }

  private pushToStore(): void {
    const state = this.store.getState();
    const patch: Record<string, unknown> = {};
    for (const c of COLLECTIONS) {
      const map = this.doc.getMap<ElementMap>(c);
      const known = this.synced.get(c)!;
      const prev = (state[c] as Item[] | undefined) ?? [];
      const editingKey = EDITING_KEY[c];
      const editingId = editingKey ? state[editingKey] : null;
      const out: Item[] = [];
      const seen = new Set<string>();
      // Keep the local order so nothing jumps around on screen.
      for (const item of prev) {
        const current = known.get(item.id);
        if (!current || !map.has(item.id)) continue;
        out.push(item.id === editingId ? item : current);
        seen.add(item.id);
      }
      map.forEach((_element, id) => {
        const current = known.get(id);
        if (!seen.has(id) && current) out.push(current);
      });
      const changed = out.length !== prev.length || out.some((item, i) => item !== prev[i]);
      const arr = changed ? out : prev;
      if (changed) patch[c] = arr;
      this.synced.set(c, new Map(arr.map(i => [i.id, i])));
      this.lastArrays.set(c, arr);
    }
    if (Object.keys(patch).length === 0) return;
    this.pushingToStore = true;
    try {
      this.store.setState(patch);
    } finally {
      this.pushingToStore = false;
    }
  }

  private scheduleSend(): void {
    if (this.sendTimer) return;
    // Trailing send: the last change of a burst always goes out.
    this.sendTimer = setTimeout(() => this.flushSend(), this.options.sendDelayMs ?? 40);
  }

  private flushSend(): void {
    if (this.sendTimer) clearTimeout(this.sendTimer);
    this.sendTimer = null;
    if (!this.pendingSend.length) return;
    const merged = Y.mergeUpdates(this.pendingSend);
    this.pendingSend = [];
    this.transport.send({ kind: 'update', data: toBase64(merged) });
  }

  private schedulePersist(): void {
    this.options.onStatus?.('saving');
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => { void this.flushPersist(); }, this.options.persistDelayMs ?? 800);
  }

  private flushPersist(): Promise<void> {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = null;
    this.persisting = this.persisting.then(async () => {
      if (!this.pendingPersist.length) return;
      const batch = this.pendingPersist;
      this.pendingPersist = [];
      const merged = Y.mergeUpdates(batch);
      try {
        await this.persistence.append(merged, readElements(this.doc));
        if (!this.pendingPersist.length) this.options.onStatus?.('saved');
      } catch (err) {
        // Keep the edits and retry; nothing is dropped while the tab stays open.
        console.warn('[BoardSync] save failed, retrying:', err);
        this.pendingPersist.unshift(merged);
        this.options.onStatus?.('offline');
        if (!this.stopped && !this.persistTimer) {
          this.persistTimer = setTimeout(() => { void this.flushPersist(); }, 3000);
        }
      }
    });
    return this.persisting;
  }
}
