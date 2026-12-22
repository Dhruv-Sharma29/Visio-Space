// ─── Card Colors ────────────────────────────────────────────────────
export type CardColor = 'cream' | 'yellow' | 'pink' | 'green' | 'blue' | 'purple';

export const CARD_COLORS: Record<CardColor, { bg: string; border: string; eyebrow: string; pin: string }> = {
  // Direction C: bright sticky fill, ink outline, ink-70% eyebrow. `pin` is now a swatch accent (= fill).
  cream: { bg: '#fff1d6', border: '#1d1a2f', eyebrow: 'rgba(29, 26, 47, 0.7)', pin: '#fff1d6' },
  yellow: { bg: '#ffe680', border: '#1d1a2f', eyebrow: 'rgba(29, 26, 47, 0.7)', pin: '#ffe680' },
  pink: { bg: '#ffc4d6', border: '#1d1a2f', eyebrow: 'rgba(29, 26, 47, 0.7)', pin: '#ffc4d6' },
  green: { bg: '#c9f2df', border: '#1d1a2f', eyebrow: 'rgba(29, 26, 47, 0.7)', pin: '#c9f2df' },
  blue: { bg: '#bfe3ff', border: '#1d1a2f', eyebrow: 'rgba(29, 26, 47, 0.7)', pin: '#bfe3ff' },
  purple: { bg: '#e3d4ff', border: '#1d1a2f', eyebrow: 'rgba(29, 26, 47, 0.7)', pin: '#e3d4ff' },
};

// ─── Shape Types & Colors ──────────────────────────────────────────
export type ShapeType = 'rectangle' | 'circle' | 'triangle' | 'diamond' | 'star' | 'hexagon';

export type ShapeColor = 'cream' | 'yellow' | 'pink' | 'green' | 'blue' | 'purple' | 'orange' | 'slate' | 'transparent';

export const SHAPE_COLORS: Record<ShapeColor, { bg: string; border: string; text: string; pin: string }> = {
  cream: { bg: '#fff1d6', border: '#1d1a2f', text: '#1d1a2f', pin: '#fff1d6' },
  yellow: { bg: '#ffe680', border: '#1d1a2f', text: '#1d1a2f', pin: '#ffe680' },
  pink: { bg: '#ffc4d6', border: '#1d1a2f', text: '#1d1a2f', pin: '#ffc4d6' },
  green: { bg: '#c9f2df', border: '#1d1a2f', text: '#1d1a2f', pin: '#c9f2df' },
  blue: { bg: '#bfe3ff', border: '#1d1a2f', text: '#1d1a2f', pin: '#bfe3ff' },
  purple: { bg: '#e3d4ff', border: '#1d1a2f', text: '#1d1a2f', pin: '#e3d4ff' },
  orange: { bg: '#ffcbb8', border: '#1d1a2f', text: '#1d1a2f', pin: '#ff5c39' },
  slate: { bg: '#e6e3f0', border: '#1d1a2f', text: '#1d1a2f', pin: '#6a6488' },
  transparent: { bg: 'transparent', border: '#1d1a2f', text: '#1d1a2f', pin: '#1d1a2f' },
};

// ─── Shape ──────────────────────────────────────────────────────────
export interface Shape {
  id: string;
  type: ShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  color: ShapeColor;
  text?: string;
  rotation: number;
  zIndex: number;
  clusterId?: string;
  createdAt: string;
  updatedAt: string;
}

// ─── Card ───────────────────────────────────────────────────────────
export interface Card {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: CardColor;
  title: string;
  body: string;
  eyebrow: string;
  clusterId?: string;
  zIndex: number;
  rotation: number;
  createdAt: string;
  updatedAt: string;
}

// ─── Connector ──────────────────────────────────────────────────────
export type ConnectorStyle = 'solid' | 'dashed';
export type ConnectorColor = 'red' | 'blue' | 'gray';

export const CONNECTOR_COLORS: Record<ConnectorColor, string> = {
  // 'red' is the default connector colour, so it maps to ink per Direction C.
  red: '#1d1a2f',
  blue: '#2f6fdf',
  gray: '#6a6488',
};

export interface Connector {
  id: string;
  // null once detached — use fromPoint/toPoint (a fixed canvas point) instead
  fromCardId: string | null;
  toCardId: string | null;
  fromPoint?: { x: number; y: number };
  toPoint?: { x: number; y: number };
  color: ConnectorColor;
  style: ConnectorStyle;
  label?: string;
}

// ─── Cluster ────────────────────────────────────────────────────────
export type ClusterColor = 'slate' | 'cream' | 'yellow' | 'pink' | 'green' | 'blue' | 'purple' | 'orange';

export const CLUSTER_COLORS: Record<ClusterColor, { bg: string; border: string; badgeBg: string; text: string }> = {
  // Direction C: light tinted group fill, ink outline. badgeBg doubles as the swatch colour in pickers.
  slate: { bg: '#f3eefe', border: '#1d1a2f', badgeBg: '#1d1a2f', text: '#ffffff' },
  cream: { bg: '#fff6e6', border: '#1d1a2f', badgeBg: '#fff1d6', text: '#1d1a2f' },
  yellow: { bg: '#fff5c9', border: '#1d1a2f', badgeBg: '#ffe680', text: '#1d1a2f' },
  pink: { bg: '#ffe4ec', border: '#1d1a2f', badgeBg: '#ffc4d6', text: '#1d1a2f' },
  green: { bg: '#e6f9f0', border: '#1d1a2f', badgeBg: '#c9f2df', text: '#1d1a2f' },
  blue: { bg: '#e3f2ff', border: '#1d1a2f', badgeBg: '#bfe3ff', text: '#1d1a2f' },
  purple: { bg: '#f1eaff', border: '#1d1a2f', badgeBg: '#e3d4ff', text: '#1d1a2f' },
  orange: { bg: '#ffe9e1', border: '#1d1a2f', badgeBg: '#ff5c39', text: '#1d1a2f' },
};

export interface Cluster {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: ClusterColor;
}

export interface TextItem {
  id: string;
  x: number;
  y: number;
  text: string;
  fontSize: number;
  color: string;
  width: number;
  rotation: number;
  zIndex: number;
  createdAt: string;
  updatedAt: string;
}

export type VoteColor = 'red' | 'yellow' | 'green' | 'blue' | 'purple';
export const VOTE_COLORS: Record<VoteColor, string> = {
  red: '#ff5c39', yellow: '#ffd84d', green: '#1f9d6b', blue: '#2f6fdf', purple: '#8b5cf6',
};

export interface VoteDot {
  id: string;
  x: number;
  y: number;
  color: VoteColor;
  zIndex: number;
  createdAt: string;
}

export interface ImageItem {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  src: string;
  name: string;
  shape: ShapeType;
  rotation: number;
  zIndex: number;
  createdAt: string;
  updatedAt: string;
}

// ─── Tool ───────────────────────────────────────────────────────────
export type Tool = 'select' | 'card' | 'shape' | 'connector' | 'cluster' | 'text' | 'vote' | 'comment' | 'hand';
export type ToolbarDock = 'left' | 'right' | 'top' | 'bottom';

// ─── Viewport ───────────────────────────────────────────────────────
export interface Viewport {
  x: number;
  y: number;
  scale: number;
}

// ─── Board State ────────────────────────────────────────────────────
export interface BoardState {
  cards: Card[];
  shapes: Shape[];
  connectors: Connector[];
  clusters: Cluster[];
  textItems?: TextItem[];
  voteDots?: VoteDot[];
  images?: ImageItem[];
}

// ─── History Entry (for undo/redo) ──────────────────────────────────
export interface HistoryEntry {
  cards: Card[];
  shapes: Shape[];
  connectors: Connector[];
  clusters: Cluster[];
  textItems: TextItem[];
  voteDots: VoteDot[];
  images?: ImageItem[];
}

// ─── Template Definition ────────────────────────────────────────────
export interface BoardTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  state: BoardState;
}

// ─── Permissions & Sharing ──────────────────────────────────────────
export type BoardRole = 'owner' | 'editor' | 'viewer';
export type PublicAccessLevel = 'private' | 'viewer' | 'editor';

export interface BoardCollaborator {
  userId: string;
  username: string;
  fullName: string;
  avatarUrl?: string | null;
  role: BoardRole;
  joinedAt?: string;
}

export interface BoardShareSettings {
  boardId: string;
  publicAccess: PublicAccessLevel;
  shareToken: string;
  shareUrl: string;
}

// ─── Comments & Notifications ───────────────────────────────────────
export interface CommentItem {
  id: string;
  boardId: string;
  cardId?: string | null;
  x: number;
  y: number;
  authorId?: string | null;
  authorName: string;
  authorAvatar?: string | null;
  body: string;
  parentCommentId?: string | null;
  resolved: boolean;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  replies?: CommentItem[];
}

export interface InAppNotification {
  id: string;
  userId: string;
  type: 'mention' | 'reply' | 'comment_resolve';
  title: string;
  body: string;
  boardId: string;
  commentId?: string | null;
  cardId?: string | null;
  x?: number;
  y?: number;
  read: boolean;
  createdAt: string;
}

// ─── Version History & Snapshots ─────────────────────────────────────
export interface BoardSnapshot {
  id: string;
  boardId: string;
  name: string;
  description?: string;
  state: BoardState;
  createdBy?: string | null;
  createdByName: string;
  createdAt: string;
  itemCount: {
    cards: number;
    shapes: number;
    clusters: number;
  };
}

// ─── Activity Log ───────────────────────────────────────────────────
export type ActivityActionType =
  | 'card_add'
  | 'card_delete'
  | 'card_edit'
  | 'shape_add'
  | 'cluster_create'
  | 'comment_add'
  | 'comment_resolve'
  | 'version_restore'
  | 'version_create'
  | 'board_share_update';

export interface ActivityLogItem {
  id: string;
  boardId: string;
  userId?: string | null;
  userName: string;
  userAvatar?: string | null;
  action: ActivityActionType;
  description: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

// ─── In-Board Search ────────────────────────────────────────────────
export type SearchMatchCategory = 'card' | 'shape' | 'text' | 'cluster' | 'comment';

export interface SearchMatch {
  id: string;
  category: SearchMatchCategory;
  title: string;
  snippet: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  color?: string;
  commentId?: string;
}

// ─── Projects / Folders ─────────────────────────────────────────────
export interface BoardProject {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  createdAt: string;
  updatedAt?: string;
}


