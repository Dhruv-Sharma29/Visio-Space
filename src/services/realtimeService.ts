import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { Viewport } from '../types/board';
import type { SyncMessage } from '../sync/boardSync';

export interface PresenceUser {
  userId: string;
  username: string;
  fullName: string;
  avatarUrl?: string;
  color: string;
  cursor?: { x: number; y: number } | null;
  viewport?: Viewport | null;
  lastActive: number;
}

export interface CursorUpdateMessage {
  userId: string;
  cursor: { x: number; y: number } | null;
  viewport?: Viewport | null;
  timestamp: number;
}

export { COLLABORATOR_COLORS, getCollaboratorColor } from '../utils/realtimeColor';
import { getCollaboratorColor } from '../utils/realtimeColor';

type PresenceListener = (users: PresenceUser[]) => void;
type CursorListener = (cursor: CursorUpdateMessage) => void;
type SyncListener = (message: SyncMessage) => void;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type CommentUpdateListener = () => void;

class RealtimeService {
  private currentBoardId: string | null = null;
  private currentUser: PresenceUser | null = null;
  // board:<id> carries presence, cursors, comment pings and sync requests (any reader);
  // board-sync:<id> carries document updates (editors only). Both are private:
  // the database decides who may join and send (see the realtime migration).
  private supabaseChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
  private syncChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
  private channelsReady = 0;
  private pendingRequest: SyncMessage | null = null;
  private broadcastChannel: BroadcastChannel | null = null;

  private presenceListeners = new Set<PresenceListener>();
  private cursorListeners = new Set<CursorListener>();
  private syncListeners = new Set<SyncListener>();
  private reconnectListeners = new Set<() => void>();
  private commentListeners = new Set<CommentUpdateListener>();

  private activePresences = new Map<string, PresenceUser>();
  private lastCursorBroadcast = 0;
  private cursorThrottleMs = 35; // ~30 fps cursor broadcast

  public joinBoard(boardId: string, user: Omit<PresenceUser, 'color' | 'lastActive'>): void {
    if (this.currentBoardId === boardId && this.currentUser?.userId === user.userId) {
      return;
    }

    this.leaveBoard();
    this.currentBoardId = boardId;
    this.currentUser = {
      ...user,
      color: getCollaboratorColor(user.userId),
      lastActive: Date.now(),
    };

    // 1. Setup local browser BroadcastChannel (guarantees multi-tab sync locally even without Supabase cloud)
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        this.broadcastChannel = new BroadcastChannel(`visiospace-board-${boardId}`);
        this.broadcastChannel.onmessage = (e) => {
          this.handleBroadcastChannelMessage(e.data);
        };

        // Broadcast presence join to other tabs
        this.postToBroadcastChannel({
          type: 'presence_join',
          user: this.currentUser,
        });
      }
    } catch {
      // BroadcastChannel not available
    }

    // 2. Setup Supabase Realtime channels (cloud boards only; local boards have no UUID)
    if (supabase && isSupabaseConfigured && UUID.test(boardId)) {
      void this.joinSupabase(boardId);
    }
  }

  private async joinSupabase(boardId: string): Promise<void> {
    if (!supabase) return;
    try {
      // Private channels are authorised with the signed-in user's JWT.
      await supabase.realtime.setAuth();
      if (this.currentBoardId !== boardId || !this.currentUser) return;
      const ready = (status: string) => {
        if (status !== 'SUBSCRIBED') return;
        this.channelsReady++;
        if (this.channelsReady >= 2 && this.pendingRequest) this.sendSync(this.pendingRequest);
        // A channel subscribing again after the first two means the socket
        // dropped and came back; broadcasts sent meanwhile are not redelivered.
        if (this.channelsReady > 2) this.reconnectListeners.forEach(fn => fn());
      };

      this.syncChannel = supabase.channel(`board-sync:${boardId}`, {
        config: { private: true, broadcast: { self: false } },
      });
      this.syncChannel
        .on('broadcast', { event: 'yjs' }, ({ payload }) => {
          this.notifySyncListeners(payload as SyncMessage);
        })
        .subscribe(ready);

      this.supabaseChannel = supabase.channel(`board:${boardId}`, {
        config: {
          private: true,
          presence: { key: this.currentUser.userId },
          broadcast: { self: false },
        },
      });

      this.supabaseChannel
        .on('presence', { event: 'sync' }, () => {
          if (!this.supabaseChannel) return;
          const state = this.supabaseChannel.presenceState();
          this.handleSupabasePresenceSync(state);
        })
        .on('presence', { event: 'join' }, ({ newPresences }) => {
          for (const p of newPresences as unknown as PresenceUser[]) {
            if (p.userId && p.userId !== this.currentUser?.userId) {
              this.activePresences.set(p.userId, p);
            }
          }
          this.notifyPresenceListeners();
        })
        .on('presence', { event: 'leave' }, ({ leftPresences }) => {
          for (const p of leftPresences as unknown as PresenceUser[]) {
            if (p.userId) {
              this.activePresences.delete(p.userId);
            }
          }
          this.notifyPresenceListeners();
        })
        .on('broadcast', { event: 'cursor_move' }, ({ payload }) => {
          this.handleRemoteCursor(payload as CursorUpdateMessage);
        })
        .on('broadcast', { event: 'sync_request' }, ({ payload }) => {
          this.notifySyncListeners(payload as SyncMessage);
        })
        .on('broadcast', { event: 'comment_update' }, () => {
          this.notifyCommentListeners();
        })
        .subscribe(async (status) => {
          ready(status);
          if (status === 'SUBSCRIBED' && this.supabaseChannel && this.currentUser) {
            await this.supabaseChannel.track(this.currentUser);
          }
        });
    } catch (err) {
      console.warn('[RealtimeService] Supabase Realtime subscription error:', err);
    }
  }

  public leaveBoard(): void {
    if (this.currentBoardId && this.currentUser) {
      // Notify leave to BroadcastChannel
      this.postToBroadcastChannel({
        type: 'presence_leave',
        userId: this.currentUser.userId,
      });
    }

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.close();
      } catch {}
      this.broadcastChannel = null;
    }

    for (const channel of [this.supabaseChannel, this.syncChannel]) {
      try {
        channel?.unsubscribe();
      } catch {}
    }
    this.supabaseChannel = null;
    this.syncChannel = null;
    this.channelsReady = 0;
    this.pendingRequest = null;

    this.currentBoardId = null;
    this.currentUser = null;
    this.activePresences.clear();
    this.notifyPresenceListeners();
  }

  public broadcastCursor(cursor: { x: number; y: number } | null, viewport?: Viewport | null): void {
    if (!this.currentBoardId || !this.currentUser) return;

    const now = Date.now();
    if (cursor !== null && now - this.lastCursorBroadcast < this.cursorThrottleMs) {
      return;
    }
    this.lastCursorBroadcast = now;

    const message: CursorUpdateMessage = {
      userId: this.currentUser.userId,
      cursor,
      viewport,
      timestamp: now,
    };

    // Send via BroadcastChannel (local tabs)
    this.postToBroadcastChannel({
      type: 'cursor_move',
      message,
    });

    // Send via Supabase Realtime
    if (this.supabaseChannel) {
      this.supabaseChannel.send({
        type: 'broadcast',
        event: 'cursor_move',
        payload: message,
      }).catch(() => {});
    }
  }

  /** Document sync: updates go to editors-only board-sync, requests to the board channel. */
  public sendSync(message: SyncMessage): void {
    if (!this.currentBoardId) return;
    this.postToBroadcastChannel({ type: 'sync', message });

    if (message.kind === 'request') {
      // Replies arrive on board-sync, so wait until both channels are joined.
      this.pendingRequest = message;
      if (this.channelsReady < 2) return;
      this.pendingRequest = null;
      this.supabaseChannel?.send({ type: 'broadcast', event: 'sync_request', payload: message }).catch(() => {});
    } else {
      this.syncChannel?.send({ type: 'broadcast', event: 'yjs', payload: message }).catch(() => {});
    }
  }

  // ─── Event Subscriptions ─────────────────────────────────────────

  public onPresence(listener: PresenceListener): () => void {
    this.presenceListeners.add(listener);
    listener(Array.from(this.activePresences.values()));
    return () => {
      this.presenceListeners.delete(listener);
    };
  }

  public onCursor(listener: CursorListener): () => void {
    this.cursorListeners.add(listener);
    return () => {
      this.cursorListeners.delete(listener);
    };
  }

  public onReconnect(listener: () => void): () => void {
    this.reconnectListeners.add(listener);
    return () => {
      this.reconnectListeners.delete(listener);
    };
  }

  public onSync(listener: SyncListener): () => void {
    this.syncListeners.add(listener);
    return () => {
      this.syncListeners.delete(listener);
    };
  }

  private notifySyncListeners(message: SyncMessage): void {
    if (!message || (message.kind !== 'update' && message.kind !== 'request')) return;
    this.syncListeners.forEach((fn) => fn(message));
  }

  public broadcastCommentUpdate(): void {
    if (!this.currentBoardId) return;

    this.postToBroadcastChannel({
      type: 'comment_update',
      timestamp: Date.now(),
    });

    if (this.supabaseChannel) {
      this.supabaseChannel.send({
        type: 'broadcast',
        event: 'comment_update',
        payload: { timestamp: Date.now() },
      }).catch(() => {});
    }
  }

  public onCommentUpdate(listener: CommentUpdateListener): () => void {
    this.commentListeners.add(listener);
    return () => {
      this.commentListeners.delete(listener);
    };
  }

  private notifyCommentListeners(): void {
    this.commentListeners.forEach((fn) => fn());
  }

  public getActivePresences(): PresenceUser[] {
    return Array.from(this.activePresences.values());
  }

  public getCurrentUser(): PresenceUser | null {
    return this.currentUser;
  }

  // ─── Internal Handlers ───────────────────────────────────────────

  private notifyPresenceListeners(): void {
    const list = Array.from(this.activePresences.values());
    this.presenceListeners.forEach((fn) => fn(list));
  }

  private handleRemoteCursor(message: CursorUpdateMessage): void {
    if (message.userId === this.currentUser?.userId) return;

    const existing = this.activePresences.get(message.userId);
    if (existing) {
      existing.cursor = message.cursor;
      if (message.viewport) existing.viewport = message.viewport;
      existing.lastActive = Date.now();
    }

    this.cursorListeners.forEach((fn) => fn(message));
  }

  private handleSupabasePresenceSync(state: Record<string, unknown[]>): void {
    for (const key of Object.keys(state)) {
      if (key === this.currentUser?.userId) continue;
      const entries = state[key] as unknown as PresenceUser[];
      if (entries && entries.length > 0) {
        const p = entries[entries.length - 1];
        if (p.userId) {
          this.activePresences.set(p.userId, {
            ...p,
            color: p.color || getCollaboratorColor(p.userId),
          });
        }
      }
    }
    this.notifyPresenceListeners();
  }

  private handleBroadcastChannelMessage(data: Record<string, unknown>): void {
    if (!data || typeof data !== 'object') return;

    switch (data.type) {
      case 'presence_join': {
        const u = data.user as PresenceUser;
        if (u && u.userId !== this.currentUser?.userId) {
          this.activePresences.set(u.userId, u);
          this.notifyPresenceListeners();

          // Reply with our own presence so the new peer learns about us
          if (this.currentUser) {
            this.postToBroadcastChannel({
              type: 'presence_heartbeat',
              user: this.currentUser,
            });
          }
        }
        break;
      }
      case 'presence_heartbeat': {
        const u = data.user as PresenceUser;
        if (u && u.userId !== this.currentUser?.userId) {
          this.activePresences.set(u.userId, u);
          this.notifyPresenceListeners();
        }
        break;
      }
      case 'presence_leave': {
        const userId = String(data.userId);
        if (this.activePresences.has(userId)) {
          this.activePresences.delete(userId);
          this.notifyPresenceListeners();
        }
        break;
      }
      case 'cursor_move': {
        const msg = data.message as CursorUpdateMessage;
        if (msg) this.handleRemoteCursor(msg);
        break;
      }
      case 'sync': {
        this.notifySyncListeners(data.message as SyncMessage);
        break;
      }
      case 'comment_update': {
        this.notifyCommentListeners();
        break;
      }
    }
  }

  private postToBroadcastChannel(msg: unknown): void {
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(msg);
      } catch {}
    }
  }
}

export const realtimeService = new RealtimeService();
