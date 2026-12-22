export type ThemeId =
  | 'paper'
  | 'ink'
  | 'celadon'
  | 'parchment'
  | 'mist'
  | 'camellia'
  | 'gruvbox-light'
  | 'pine'
  | 'obsidian'
  | 'gruvbox-dark';
export type EntityKind = 'character' | 'location' | 'lore';
export type ForeshadowStatus = 'planted' | 'hinted' | 'resolved';
export type WorkspaceMode = 'write' | 'outline' | 'codex' | 'board' | 'map';
export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error';

export interface SyncMeta {
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export interface Book extends SyncMeta {
  id: string;
  title: string;
  subtitle: string;
  dailyWordGoal: number;
  theme: ThemeId;
  createdAt: number;
}

export interface Chapter extends SyncMeta {
  id: string;
  bookId: string;
  volumeName: string;
  title: string;
  summary: string;
  contentJson: Record<string, unknown>;
  wordCount: number;
  orderIndex: number;
  primaryPinId: string | null;
  createdAt: number;
}

export interface ChapterSnapshot {
  id: string;
  chapterId: string;
  reason: 'sync_conflict' | 'manual' | 'auto';
  contentJson: Record<string, unknown>;
  createdAt: number;
  deviceId: string;
}

export interface Entity extends SyncMeta {
  id: string;
  bookId: string;
  kind: EntityKind;
  name: string;
  aliases: string[];
  summary: string;
  detailsMd: string;
  tags: string[];
  createdAt: number;
}

export interface Foreshadowing extends SyncMeta {
  id: string;
  bookId: string;
  title: string;
  excerpt: string;
  status: ForeshadowStatus;
  plantedChapterId: string | null;
  resolvedChapterId: string | null;
  linkedEntityIds: string[];
  note: string;
  createdAt: number;
}

export interface WorldMap extends SyncMeta {
  id: string;
  bookId: string;
  name: string;
  bgImagePath: string | null;
  width: number;
  height: number;
}

export interface MapPin extends SyncMeta {
  id: string;
  mapId: string;
  entityId: string | null;
  label: string;
  x: number;
  y: number;
  pinType: 'city' | 'landmark' | 'region';
  description: string;
}

export interface MapRoute extends SyncMeta {
  id: string;
  mapId: string;
  fromPinId: string;
  toPinId: string;
  chapterId: string | null;
  travelNote: string;
  style: 'solid' | 'dashed';
}

export interface BoardNode extends SyncMeta {
  id: string;
  bookId: string;
  refType: 'entity' | 'foreshadowing' | 'note';
  refId: string;
  x: number;
  y: number;
  collapsed: boolean;
}

export interface BoardEdge extends SyncMeta {
  id: string;
  bookId: string;
  sourceNodeId: string;
  targetNodeId: string;
  label: string;
  lineStyle: 'solid' | 'dashed';
}

export interface BookWorkspaceData {
  book: Book;
  chapters: Chapter[];
  chapterSnapshots?: ChapterSnapshot[];
  entities: Entity[];
  foreshadowings: Foreshadowing[];
  worldMap: WorldMap | null;
  mapPins: MapPin[];
  mapRoutes: MapRoute[];
  boardNodes: BoardNode[];
  boardEdges: BoardEdge[];
}

export interface BookSummary {
  id: string;
  title: string;
  subtitle: string;
  theme: ThemeId;
  dailyWordGoal: number;
  updatedAt: number;
  chapterCount: number;
  totalWords: number;
}

export type TrashItemKind =
  | 'book'
  | 'chapter'
  | 'entity'
  | 'foreshadowing'
  | 'map_pin'
  | 'stage';

export interface TrashItem {
  id: string;
  kind: TrashItemKind;
  bookId: string;
  title: string;
  subtitle: string;
  deletedAt: number;
}
