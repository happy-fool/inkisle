import type Database from '@tauri-apps/plugin-sql';
import { getDb } from '@/db/connection';
import { createSeedWorkspaceData } from '@/db/seedData';
import { getDeviceId, isTauriRuntime } from '@/lib/device';
import type {
  BoardEdge,
  BoardNode,
  Book,
  BookSummary,
  BookWorkspaceData,
  Chapter,
  ChapterSnapshot,
  Entity,
  EntityKind,
  ForeshadowStatus,
  Foreshadowing,
  MapPin,
  MapRoute,
  ThemeId,
  TrashItem,
  TrashItemKind,
  WorldMap,
} from '@/types/schema';

const FALLBACK_STORAGE_KEY = 'inkisle_sqlite_fallback_v2';
const FALLBACK_LIBRARY_KEY = 'inkisle_books_library_v1';
const FALLBACK_TRASH_KEY = 'inkisle_trash_fallback_v1';
const ACTIVE_BOOK_KEY = 'inkisle_active_book_id';

interface BookRow {
  id: string;
  title: string;
  subtitle: string;
  daily_word_goal: number;
  theme: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
}

interface ChapterRow {
  id: string;
  book_id: string;
  volume_name: string;
  title: string;
  summary: string;
  content_json: string;
  word_count: number;
  order_index: number;
  primary_pin_id: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
}

interface EntityRow {
  id: string;
  book_id: string;
  kind: string;
  name: string;
  aliases_json: string;
  summary: string;
  details_md: string;
  tags_json: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
}

interface ForeshadowingRow {
  id: string;
  book_id: string;
  title: string;
  excerpt: string;
  status: string;
  planted_chapter_id: string | null;
  resolved_chapter_id: string | null;
  linked_entity_ids_json: string;
  note: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
}

interface WorldMapRow {
  id: string;
  book_id: string;
  name: string;
  bg_image_path: string | null;
  width: number;
  height: number;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
}

interface MapPinRow {
  id: string;
  map_id: string;
  entity_id: string | null;
  label: string;
  x: number;
  y: number;
  pin_type: string;
  description: string;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
}

interface MapRouteRow {
  id: string;
  map_id: string;
  from_pin_id: string;
  to_pin_id: string;
  chapter_id: string | null;
  travel_note: string;
  style: string;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
}

interface BoardNodeRow {
  id: string;
  book_id: string;
  ref_type: string;
  ref_id: string;
  x: number;
  y: number;
  collapsed: number;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
}

interface BoardEdgeRow {
  id: string;
  book_id: string;
  source_node_id: string;
  target_node_id: string;
  label: string;
  line_style: string;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
}

interface ChapterSnapshotRow {
  id: string;
  chapter_id: string;
  reason: string;
  content_json: string;
  created_at: number;
  device_id: string;
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isThemeId(value: string): value is ThemeId {
  return (
    value === 'paper' ||
    value === 'ink' ||
    value === 'celadon' ||
    value === 'parchment' ||
    value === 'mist' ||
    value === 'camellia' ||
    value === 'gruvbox-light' ||
    value === 'pine' ||
    value === 'obsidian' ||
    value === 'gruvbox-dark'
  );
}

function isEntityKind(value: string): value is EntityKind {
  return value === 'character' || value === 'location' || value === 'lore';
}

function isForeshadowStatus(value: string): value is ForeshadowStatus {
  return value === 'planted' || value === 'hinted' || value === 'resolved';
}

function readFallbackLibrary(): Record<string, BookWorkspaceData> {
  try {
    const raw = window.localStorage.getItem(FALLBACK_LIBRARY_KEY);
    if (raw) {
      return JSON.parse(raw) as Record<string, BookWorkspaceData>;
    }
    const legacy = window.localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as BookWorkspaceData;
      const lib: Record<string, BookWorkspaceData> = {
        [parsed.book.id]: parsed,
      };
      window.localStorage.setItem(FALLBACK_LIBRARY_KEY, JSON.stringify(lib));
      return lib;
    }
    return {};
  } catch {
    return {};
  }
}

function writeFallbackLibrary(lib: Record<string, BookWorkspaceData>): void {
  window.localStorage.setItem(FALLBACK_LIBRARY_KEY, JSON.stringify(lib));
}

function getActiveFallbackBookId(): string | null {
  return window.localStorage.getItem(ACTIVE_BOOK_KEY);
}

function setActiveFallbackBookId(bookId: string): void {
  window.localStorage.setItem(ACTIVE_BOOK_KEY, bookId);
}

function readFallbackData(bookId?: string): BookWorkspaceData | null {
  const lib = readFallbackLibrary();
  const targetId = bookId ?? getActiveFallbackBookId();
  if (targetId && lib[targetId]) {
    return lib[targetId] ?? null;
  }
  const first = Object.values(lib)[0];
  return first ?? null;
}

function writeFallbackData(data: BookWorkspaceData): void {
  const lib = readFallbackLibrary();
  lib[data.book.id] = data;
  writeFallbackLibrary(lib);
  setActiveFallbackBookId(data.book.id);
}

interface FallbackTrashRecord {
  id: string;
  kind: TrashItemKind;
  bookId: string;
  title: string;
  subtitle: string;
  deletedAt: number;
  payload: unknown;
}

function readFallbackTrash(): FallbackTrashRecord[] {
  try {
    const raw = window.localStorage.getItem(FALLBACK_TRASH_KEY);
    return raw ? (JSON.parse(raw) as FallbackTrashRecord[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackTrash(list: FallbackTrashRecord[]): void {
  window.localStorage.setItem(FALLBACK_TRASH_KEY, JSON.stringify(list));
}

function pushFallbackTrash(record: FallbackTrashRecord): void {
  const list = readFallbackTrash().filter(
    (item) => !(item.kind === record.kind && item.id === record.id),
  );
  list.unshift(record);
  writeFallbackTrash(list.slice(0, 120));
}

async function seedSqliteDatabase(db: Database, seed: BookWorkspaceData): Promise<void> {
  const { book } = seed;
  await db.execute(
    `INSERT OR IGNORE INTO books
      (id, title, subtitle, daily_word_goal, theme, created_at, updated_at, deleted_at, device_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      book.id,
      book.title,
      book.subtitle,
      book.dailyWordGoal,
      book.theme,
      book.createdAt,
      book.updatedAt,
      book.deletedAt,
      book.deviceId,
    ],
  );

  for (const ch of seed.chapters) {
    await db.execute(
      `INSERT OR IGNORE INTO chapters
        (id, book_id, volume_name, title, summary, content_json, word_count, order_index, primary_pin_id, created_at, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        ch.id,
        ch.bookId,
        ch.volumeName,
        ch.title,
        ch.summary,
        JSON.stringify(ch.contentJson),
        ch.wordCount,
        ch.orderIndex,
        ch.primaryPinId,
        ch.createdAt,
        ch.updatedAt,
        ch.deletedAt,
        ch.deviceId,
      ],
    );
  }

  for (const ent of seed.entities) {
    await db.execute(
      `INSERT OR IGNORE INTO entities
        (id, book_id, kind, name, aliases_json, summary, details_md, tags_json, created_at, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        ent.id,
        ent.bookId,
        ent.kind,
        ent.name,
        JSON.stringify(ent.aliases),
        ent.summary,
        ent.detailsMd,
        JSON.stringify(ent.tags),
        ent.createdAt,
        ent.updatedAt,
        ent.deletedAt,
        ent.deviceId,
      ],
    );
  }

  for (const fs of seed.foreshadowings) {
    await db.execute(
      `INSERT OR IGNORE INTO foreshadowings
        (id, book_id, title, excerpt, status, planted_chapter_id, resolved_chapter_id, linked_entity_ids_json, note, created_at, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        fs.id,
        fs.bookId,
        fs.title,
        fs.excerpt,
        fs.status,
        fs.plantedChapterId,
        fs.resolvedChapterId,
        JSON.stringify(fs.linkedEntityIds),
        fs.note,
        fs.createdAt,
        fs.updatedAt,
        fs.deletedAt,
        fs.deviceId,
      ],
    );
  }

  if (seed.worldMap) {
    const wm = seed.worldMap;
    await db.execute(
      `INSERT OR IGNORE INTO world_maps
        (id, book_id, name, bg_image_path, width, height, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        wm.id,
        wm.bookId,
        wm.name,
        wm.bgImagePath,
        wm.width,
        wm.height,
        wm.updatedAt,
        wm.deletedAt,
        wm.deviceId,
      ],
    );
  }

  for (const pin of seed.mapPins) {
    await db.execute(
      `INSERT OR IGNORE INTO map_pins
        (id, map_id, entity_id, label, x, y, pin_type, description, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        pin.id,
        pin.mapId,
        pin.entityId,
        pin.label,
        pin.x,
        pin.y,
        pin.pinType,
        pin.description,
        pin.updatedAt,
        pin.deletedAt,
        pin.deviceId,
      ],
    );
  }

  for (const route of seed.mapRoutes) {
    await db.execute(
      `INSERT OR IGNORE INTO map_routes
        (id, map_id, from_pin_id, to_pin_id, chapter_id, travel_note, style, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        route.id,
        route.mapId,
        route.fromPinId,
        route.toPinId,
        route.chapterId,
        route.travelNote,
        route.style,
        route.updatedAt,
        route.deletedAt,
        route.deviceId,
      ],
    );
  }

  for (const node of seed.boardNodes) {
    await db.execute(
      `INSERT OR IGNORE INTO board_nodes
        (id, book_id, ref_type, ref_id, x, y, collapsed, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        node.id,
        node.bookId,
        node.refType,
        node.refId,
        node.x,
        node.y,
        node.collapsed ? 1 : 0,
        node.updatedAt,
        node.deletedAt,
        node.deviceId,
      ],
    );
  }

  for (const edge of seed.boardEdges) {
    await db.execute(
      `INSERT OR IGNORE INTO board_edges
        (id, book_id, source_node_id, target_node_id, label, line_style, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        edge.id,
        edge.bookId,
        edge.sourceNodeId,
        edge.targetNodeId,
        edge.label,
        edge.lineStyle,
        edge.updatedAt,
        edge.deletedAt,
        edge.deviceId,
      ],
    );
  }
}

async function loadSqliteWorkspaceForBookRow(
  db: Database,
  bookRow: BookRow,
): Promise<BookWorkspaceData> {
  const book: Book = {
    id: bookRow.id,
    title: bookRow.title,
    subtitle: bookRow.subtitle,
    dailyWordGoal: bookRow.daily_word_goal,
    theme: isThemeId(bookRow.theme) ? bookRow.theme : 'paper',
    createdAt: bookRow.created_at,
    updatedAt: bookRow.updated_at,
    deletedAt: bookRow.deleted_at,
    deviceId: bookRow.device_id,
  };

  const [
    chapterRows,
    snapshotRows,
    entityRows,
    foreshadowRows,
    mapRows,
    boardNodeRows,
    boardEdgeRows,
  ] = await Promise.all([
    db.select<ChapterRow[]>(
      'SELECT * FROM chapters WHERE book_id = $1 AND deleted_at IS NULL ORDER BY order_index ASC',
      [book.id],
    ),
    db.select<ChapterSnapshotRow[]>(
      `SELECT cs.* FROM chapter_snapshots cs
       INNER JOIN chapters c ON c.id = cs.chapter_id
       WHERE c.book_id = $1
       ORDER BY cs.created_at DESC
       LIMIT 40`,
      [book.id],
    ),
    db.select<EntityRow[]>(
      'SELECT * FROM entities WHERE book_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC',
      [book.id],
    ),
    db.select<ForeshadowingRow[]>(
      'SELECT * FROM foreshadowings WHERE book_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC',
      [book.id],
    ),
    db.select<WorldMapRow[]>(
      'SELECT * FROM world_maps WHERE book_id = $1 AND deleted_at IS NULL LIMIT 1',
      [book.id],
    ),
    db.select<BoardNodeRow[]>(
      'SELECT * FROM board_nodes WHERE book_id = $1 AND deleted_at IS NULL',
      [book.id],
    ),
    db.select<BoardEdgeRow[]>(
      'SELECT * FROM board_edges WHERE book_id = $1 AND deleted_at IS NULL',
      [book.id],
    ),
  ]);

  const chapters: Chapter[] = chapterRows.map((row) => ({
    id: row.id,
    bookId: row.book_id,
    volumeName: row.volume_name,
    title: row.title,
    summary: row.summary,
    contentJson: safeParseJson<Record<string, unknown>>(row.content_json, {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    }),
    wordCount: row.word_count,
    orderIndex: row.order_index,
    primaryPinId: row.primary_pin_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    deviceId: row.device_id,
  }));

  const entities: Entity[] = entityRows.map((row) => ({
    id: row.id,
    bookId: row.book_id,
    kind: isEntityKind(row.kind) ? row.kind : 'lore',
    name: row.name,
    aliases: safeParseJson<string[]>(row.aliases_json, []),
    summary: row.summary,
    detailsMd: row.details_md,
    tags: safeParseJson<string[]>(row.tags_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    deviceId: row.device_id,
  }));

  const foreshadowings: Foreshadowing[] = foreshadowRows.map((row) => ({
    id: row.id,
    bookId: row.book_id,
    title: row.title,
    excerpt: row.excerpt,
    status: isForeshadowStatus(row.status) ? row.status : 'planted',
    plantedChapterId: row.planted_chapter_id,
    resolvedChapterId: row.resolved_chapter_id,
    linkedEntityIds: safeParseJson<string[]>(row.linked_entity_ids_json, []),
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    deviceId: row.device_id,
  }));

  const mapRow = mapRows[0];
  const worldMap: WorldMap | null = mapRow
    ? {
        id: mapRow.id,
        bookId: mapRow.book_id,
        name: mapRow.name,
        bgImagePath: mapRow.bg_image_path,
        width: mapRow.width,
        height: mapRow.height,
        updatedAt: mapRow.updated_at,
        deletedAt: mapRow.deleted_at,
        deviceId: mapRow.device_id,
      }
    : null;

  let mapPins: MapPin[] = [];
  let mapRoutes: MapRoute[] = [];

  if (worldMap) {
    const [pinRows, routeRows] = await Promise.all([
      db.select<MapPinRow[]>(
        'SELECT * FROM map_pins WHERE map_id = $1 AND deleted_at IS NULL',
        [worldMap.id],
      ),
      db.select<MapRouteRow[]>(
        'SELECT * FROM map_routes WHERE map_id = $1 AND deleted_at IS NULL',
        [worldMap.id],
      ),
    ]);

    mapPins = pinRows.map((row) => ({
      id: row.id,
      mapId: row.map_id,
      entityId: row.entity_id,
      label: row.label,
      x: row.x,
      y: row.y,
      pinType:
        row.pin_type === 'landmark' || row.pin_type === 'region'
          ? row.pin_type
          : 'city',
      description: row.description,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
      deviceId: row.device_id,
    }));

    mapRoutes = routeRows.map((row) => ({
      id: row.id,
      mapId: row.map_id,
      fromPinId: row.from_pin_id,
      toPinId: row.to_pin_id,
      chapterId: row.chapter_id,
      travelNote: row.travel_note,
      style: row.style === 'dashed' ? 'dashed' : 'solid',
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
      deviceId: row.device_id,
    }));
  }

  const boardNodes: BoardNode[] = boardNodeRows.map((row) => ({
    id: row.id,
    bookId: row.book_id,
    refType:
      row.ref_type === 'foreshadowing' || row.ref_type === 'note'
        ? row.ref_type
        : 'entity',
    refId: row.ref_id,
    x: row.x,
    y: row.y,
    collapsed: row.collapsed === 1,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    deviceId: row.device_id,
  }));

  const boardEdges: BoardEdge[] = boardEdgeRows.map((row) => ({
    id: row.id,
    bookId: row.book_id,
    sourceNodeId: row.source_node_id,
    targetNodeId: row.target_node_id,
    label: row.label,
    lineStyle: row.line_style === 'dashed' ? 'dashed' : 'solid',
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    deviceId: row.device_id,
  }));

  const chapterSnapshots: ChapterSnapshot[] = snapshotRows.map((row) => ({
    id: row.id,
    chapterId: row.chapter_id,
    reason:
      row.reason === 'sync_conflict' || row.reason === 'manual'
        ? row.reason
        : 'auto',
    contentJson: safeParseJson<Record<string, unknown>>(row.content_json, {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    }),
    createdAt: row.created_at,
    deviceId: row.device_id,
  }));

  return {
    book,
    chapters,
    chapterSnapshots,
    entities,
    foreshadowings,
    worldMap,
    mapPins,
    mapRoutes,
    boardNodes,
    boardEdges,
  };
}

export const inkRepository = {
  async listBooks(): Promise<BookSummary[]> {
    if (!isTauriRuntime()) {
      const lib = readFallbackLibrary();
      return Object.values(lib)
        .map((ws) => ({
          id: ws.book.id,
          title: ws.book.title,
          subtitle: ws.book.subtitle,
          theme: ws.book.theme,
          dailyWordGoal: ws.book.dailyWordGoal,
          updatedAt: ws.book.updatedAt,
          chapterCount: ws.chapters.length,
          totalWords: ws.chapters.reduce((sum, ch) => sum + ch.wordCount, 0),
        }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    }

    const db = await getDb();
    interface BookSummaryRow {
      id: string;
      title: string;
      subtitle: string;
      theme: string;
      daily_word_goal: number;
      updated_at: number;
      chapter_count: number;
      total_words: number;
    }
    const rows = await db.select<BookSummaryRow[]>(
      `SELECT b.id, b.title, b.subtitle, b.theme, b.daily_word_goal, b.updated_at,
              COUNT(c.id) AS chapter_count,
              COALESCE(SUM(c.word_count), 0) AS total_words
       FROM books b
       LEFT JOIN chapters c ON c.book_id = b.id AND c.deleted_at IS NULL
       WHERE b.deleted_at IS NULL
       GROUP BY b.id
       ORDER BY b.updated_at DESC`,
    );

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      subtitle: r.subtitle,
      theme: isThemeId(r.theme) ? r.theme : 'paper',
      dailyWordGoal: r.daily_word_goal,
      updatedAt: r.updated_at,
      chapterCount: Number(r.chapter_count ?? 0),
      totalWords: Number(r.total_words ?? 0),
    }));
  },

  async createBookWorkspace(data: BookWorkspaceData): Promise<void> {
    if (!isTauriRuntime()) {
      writeFallbackData(data);
      return;
    }

    const db = await getDb();
    await seedSqliteDatabase(db, data);
  },

  async updateBookMeta(
    bookId: string,
    patch: { title: string; subtitle: string; dailyWordGoal: number },
    updatedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData(bookId);
      if (current) {
        current.book.title = patch.title;
        current.book.subtitle = patch.subtitle;
        current.book.dailyWordGoal = patch.dailyWordGoal;
        current.book.updatedAt = updatedAt;
        current.book.deviceId = deviceId;
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `UPDATE books
       SET title = $1, subtitle = $2, daily_word_goal = $3, updated_at = $4, device_id = $5
       WHERE id = $6`,
      [
        patch.title,
        patch.subtitle,
        patch.dailyWordGoal,
        updatedAt,
        deviceId,
        bookId,
      ],
    );
  },

  async softDeleteBook(
    bookId: string,
    deletedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const lib = readFallbackLibrary();
      const target = lib[bookId];
      if (target) {
        pushFallbackTrash({
          id: target.book.id,
          kind: 'book',
          bookId: target.book.id,
          title: `《${target.book.title}》`,
          subtitle: `${target.chapters.length} 章 · ${target.book.subtitle || '完整书籍工程'}`,
          deletedAt,
          payload: target,
        });
      }
      delete lib[bookId];
      writeFallbackLibrary(lib);
      const next = Object.keys(lib)[0];
      if (next) setActiveFallbackBookId(next);
      return;
    }

    const db = await getDb();
    await db.execute(
      'UPDATE books SET deleted_at = $1, updated_at = $2, device_id = $3 WHERE id = $4',
      [deletedAt, deletedAt, deviceId, bookId],
    );
  },

  async renameVolume(
    bookId: string,
    oldVolumeName: string,
    newVolumeName: string,
    updatedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData(bookId);
      if (current) {
        for (const ch of current.chapters) {
          if (ch.volumeName === oldVolumeName) {
            ch.volumeName = newVolumeName;
            ch.updatedAt = updatedAt;
            ch.deviceId = deviceId;
          }
        }
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `UPDATE chapters
       SET volume_name = $1, updated_at = $2, device_id = $3
       WHERE book_id = $4 AND volume_name = $5 AND deleted_at IS NULL`,
      [newVolumeName, updatedAt, deviceId, bookId, oldVolumeName],
    );
  },

  async loadOrSeedWorkspace(requestedBookId?: string): Promise<BookWorkspaceData> {
    const deviceId = getDeviceId();

    if (!isTauriRuntime()) {
      const existing = readFallbackData(requestedBookId);
      if (existing) {
        setActiveFallbackBookId(existing.book.id);
        return existing;
      }
      const seed = createSeedWorkspaceData(deviceId);
      writeFallbackData(seed);
      return seed;
    }

    const db = await getDb();
    let bookRows: BookRow[] = [];

    if (requestedBookId) {
      bookRows = await db.select<BookRow[]>(
        'SELECT * FROM books WHERE id = $1 AND deleted_at IS NULL LIMIT 1',
        [requestedBookId],
      );
    }

    if (bookRows.length === 0) {
      bookRows = await db.select<BookRow[]>(
        'SELECT * FROM books WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1',
      );
    }

    if (bookRows.length === 0) {
      const seed = createSeedWorkspaceData(deviceId);
      await seedSqliteDatabase(db, seed);
      bookRows = await db.select<BookRow[]>(
        'SELECT * FROM books WHERE deleted_at IS NULL ORDER BY created_at ASC LIMIT 1',
      );
    }

    const bookRow = bookRows[0];
    if (!bookRow) {
      throw new Error('Failed to initialize default InkIsle book');
    }

    return loadSqliteWorkspaceForBookRow(db, bookRow);
  },

  async loadBookWorkspaceById(
    bookId: string,
  ): Promise<BookWorkspaceData | null> {
    if (!isTauriRuntime()) {
      const lib = readFallbackLibrary();
      return lib[bookId] ?? null;
    }
    const db = await getDb();
    const rows = await db.select<BookRow[]>(
      'SELECT * FROM books WHERE id = $1 AND deleted_at IS NULL LIMIT 1',
      [bookId],
    );
    const bookRow = rows[0];
    if (!bookRow) return null;
    return loadSqliteWorkspaceForBookRow(db, bookRow);
  },

  async loadAllWorkspaces(): Promise<BookWorkspaceData[]> {
    if (!isTauriRuntime()) {
      const lib = readFallbackLibrary();
      return Object.values(lib).sort(
        (a, b) => b.book.updatedAt - a.book.updatedAt,
      );
    }
    const db = await getDb();
    const bookRows = await db.select<BookRow[]>(
      'SELECT * FROM books WHERE deleted_at IS NULL ORDER BY updated_at DESC',
    );
    const result: BookWorkspaceData[] = [];
    for (const row of bookRows) {
      result.push(await loadSqliteWorkspaceForBookRow(db, row));
    }
    return result;
  },

  async updateBookTheme(
    bookId: string,
    theme: ThemeId,
    updatedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current && current.book.id === bookId) {
        current.book.theme = theme;
        current.book.updatedAt = updatedAt;
        current.book.deviceId = deviceId;
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      'UPDATE books SET theme = $1, updated_at = $2, device_id = $3 WHERE id = $4',
      [theme, updatedAt, deviceId, bookId],
    );
  },

  async saveChapter(chapter: Chapter): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const idx = current.chapters.findIndex((c) => c.id === chapter.id);
        if (idx >= 0) {
          current.chapters[idx] = chapter;
        } else {
          current.chapters.push(chapter);
        }
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `UPDATE chapters
       SET volume_name = $1,
           title = $2,
           summary = $3,
           content_json = $4,
           word_count = $5,
           order_index = $6,
           primary_pin_id = $7,
           updated_at = $8,
           device_id = $9
       WHERE id = $10`,
      [
        chapter.volumeName,
        chapter.title,
        chapter.summary,
        JSON.stringify(chapter.contentJson),
        chapter.wordCount,
        chapter.orderIndex,
        chapter.primaryPinId,
        chapter.updatedAt,
        chapter.deviceId,
        chapter.id,
      ],
    );
  },

  async createChapter(chapter: Chapter): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        current.chapters.push(chapter);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO chapters
        (id, book_id, volume_name, title, summary, content_json, word_count, order_index, primary_pin_id, created_at, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        chapter.id,
        chapter.bookId,
        chapter.volumeName,
        chapter.title,
        chapter.summary,
        JSON.stringify(chapter.contentJson),
        chapter.wordCount,
        chapter.orderIndex,
        chapter.primaryPinId,
        chapter.createdAt,
        chapter.updatedAt,
        chapter.deletedAt,
        chapter.deviceId,
      ],
    );
  },

  async softDeleteChapter(
    chapterId: string,
    deletedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const target = current.chapters.find((c) => c.id === chapterId);
        if (target) {
          pushFallbackTrash({
            id: target.id,
            kind: 'chapter',
            bookId: target.bookId,
            title: target.title || '未命名章节',
            subtitle: `${target.volumeName} · ${target.wordCount} 字`,
            deletedAt,
            payload: { ...target, deletedAt },
          });
        }
        current.chapters = current.chapters.filter((c) => c.id !== chapterId);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      'UPDATE chapters SET deleted_at = $1, updated_at = $2, device_id = $3 WHERE id = $4',
      [deletedAt, deletedAt, deviceId, chapterId],
    );
  },

  async reorderChapters(
    updates: Array<{
      id: string;
      orderIndex: number;
      updatedAt: number;
      deviceId: string;
    }>,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const orderMap = new Map(updates.map((u) => [u.id, u]));
        for (const ch of current.chapters) {
          const patch = orderMap.get(ch.id);
          if (patch) {
            ch.orderIndex = patch.orderIndex;
            ch.updatedAt = patch.updatedAt;
            ch.deviceId = patch.deviceId;
          }
        }
        current.chapters.sort((a, b) => a.orderIndex - b.orderIndex);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    for (const item of updates) {
      await db.execute(
        'UPDATE chapters SET order_index = $1, updated_at = $2, device_id = $3 WHERE id = $4',
        [item.orderIndex, item.updatedAt, item.deviceId, item.id],
      );
    }
  },

  async createForeshadowing(fs: Foreshadowing): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        current.foreshadowings.push(fs);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO foreshadowings
        (id, book_id, title, excerpt, status, planted_chapter_id, resolved_chapter_id, linked_entity_ids_json, note, created_at, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        fs.id,
        fs.bookId,
        fs.title,
        fs.excerpt,
        fs.status,
        fs.plantedChapterId,
        fs.resolvedChapterId,
        JSON.stringify(fs.linkedEntityIds),
        fs.note,
        fs.createdAt,
        fs.updatedAt,
        fs.deletedAt,
        fs.deviceId,
      ],
    );
  },

  async updateForeshadowing(fs: Foreshadowing): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const idx = current.foreshadowings.findIndex((item) => item.id === fs.id);
        if (idx >= 0) {
          current.foreshadowings[idx] = fs;
          writeFallbackData(current);
        }
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `UPDATE foreshadowings
       SET title = $1,
           excerpt = $2,
           status = $3,
           planted_chapter_id = $4,
           resolved_chapter_id = $5,
           linked_entity_ids_json = $6,
           note = $7,
           updated_at = $8,
           device_id = $9
       WHERE id = $10`,
      [
        fs.title,
        fs.excerpt,
        fs.status,
        fs.plantedChapterId,
        fs.resolvedChapterId,
        JSON.stringify(fs.linkedEntityIds),
        fs.note,
        fs.updatedAt,
        fs.deviceId,
        fs.id,
      ],
    );
  },

  async softDeleteForeshadowing(
    id: string,
    deletedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const target = current.foreshadowings.find((f) => f.id === id);
        if (target) {
          pushFallbackTrash({
            id: target.id,
            kind: 'foreshadowing',
            bookId: target.bookId,
            title: target.title,
            subtitle: target.excerpt.slice(0, 48),
            deletedAt,
            payload: { ...target, deletedAt },
          });
        }
        current.foreshadowings = current.foreshadowings.filter((f) => f.id !== id);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      'UPDATE foreshadowings SET deleted_at = $1, updated_at = $2, device_id = $3 WHERE id = $4',
      [deletedAt, deletedAt, deviceId, id],
    );
  },

  async createEntity(entity: Entity): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        current.entities.push(entity);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO entities
        (id, book_id, kind, name, aliases_json, summary, details_md, tags_json, created_at, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        entity.id,
        entity.bookId,
        entity.kind,
        entity.name,
        JSON.stringify(entity.aliases),
        entity.summary,
        entity.detailsMd,
        JSON.stringify(entity.tags),
        entity.createdAt,
        entity.updatedAt,
        entity.deletedAt,
        entity.deviceId,
      ],
    );
  },

  async updateEntity(entity: Entity): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const idx = current.entities.findIndex((e) => e.id === entity.id);
        if (idx >= 0) {
          current.entities[idx] = entity;
          writeFallbackData(current);
        }
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `UPDATE entities
       SET kind = $1,
           name = $2,
           aliases_json = $3,
           summary = $4,
           details_md = $5,
           tags_json = $6,
           updated_at = $7,
           device_id = $8
       WHERE id = $9`,
      [
        entity.kind,
        entity.name,
        JSON.stringify(entity.aliases),
        entity.summary,
        entity.detailsMd,
        JSON.stringify(entity.tags),
        entity.updatedAt,
        entity.deviceId,
        entity.id,
      ],
    );
  },

  async softDeleteEntity(
    id: string,
    deletedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const target = current.entities.find((e) => e.id === id);
        if (target) {
          const kindLabel =
            target.kind === 'character'
              ? '角色'
              : target.kind === 'location'
                ? '地点'
                : '设定';
          pushFallbackTrash({
            id: target.id,
            kind: 'entity',
            bookId: target.bookId,
            title: `${kindLabel} · ${target.name}`,
            subtitle: target.summary || target.detailsMd.slice(0, 48),
            deletedAt,
            payload: { ...target, deletedAt },
          });
        }
        current.entities = current.entities.filter((e) => e.id !== id);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      'UPDATE entities SET deleted_at = $1, updated_at = $2, device_id = $3 WHERE id = $4',
      [deletedAt, deletedAt, deviceId, id],
    );
  },

  async upsertBoardNodes(nodes: BoardNode[]): Promise<void> {
    if (nodes.length === 0) return;

    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        for (const node of nodes) {
          const idx = current.boardNodes.findIndex((n) => n.id === node.id);
          if (idx >= 0) {
            current.boardNodes[idx] = node;
          } else {
            current.boardNodes.push(node);
          }
        }
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    for (const node of nodes) {
      await db.execute(
        `INSERT INTO board_nodes
          (id, book_id, ref_type, ref_id, x, y, collapsed, updated_at, deleted_at, device_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT(id) DO UPDATE SET
           x = excluded.x,
           y = excluded.y,
           collapsed = excluded.collapsed,
           updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at,
           device_id = excluded.device_id`,
        [
          node.id,
          node.bookId,
          node.refType,
          node.refId,
          node.x,
          node.y,
          node.collapsed ? 1 : 0,
          node.updatedAt,
          node.deletedAt,
          node.deviceId,
        ],
      );
    }
  },

  async softDeleteBoardNode(
    nodeId: string,
    deletedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        current.boardNodes = current.boardNodes.filter((n) => n.id !== nodeId);
        current.boardEdges = current.boardEdges.filter(
          (e) => e.sourceNodeId !== nodeId && e.targetNodeId !== nodeId,
        );
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      'UPDATE board_nodes SET deleted_at = $1, updated_at = $2, device_id = $3 WHERE id = $4',
      [deletedAt, deletedAt, deviceId, nodeId],
    );
    await db.execute(
      'UPDATE board_edges SET deleted_at = $1, updated_at = $2, device_id = $3 WHERE source_node_id = $4 OR target_node_id = $4',
      [deletedAt, deletedAt, deviceId, nodeId],
    );
  },

  async createBoardEdge(edge: BoardEdge): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        current.boardEdges.push(edge);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO board_edges
        (id, book_id, source_node_id, target_node_id, label, line_style, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        edge.id,
        edge.bookId,
        edge.sourceNodeId,
        edge.targetNodeId,
        edge.label,
        edge.lineStyle,
        edge.updatedAt,
        edge.deletedAt,
        edge.deviceId,
      ],
    );
  },

  async updateBoardEdge(edge: BoardEdge): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const idx = current.boardEdges.findIndex((e) => e.id === edge.id);
        if (idx >= 0) {
          current.boardEdges[idx] = edge;
          writeFallbackData(current);
        }
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `UPDATE board_edges
       SET label = $1,
           line_style = $2,
           updated_at = $3,
           device_id = $4
       WHERE id = $5`,
      [edge.label, edge.lineStyle, edge.updatedAt, edge.deviceId, edge.id],
    );
  },

  async softDeleteBoardEdge(
    edgeId: string,
    deletedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        current.boardEdges = current.boardEdges.filter((e) => e.id !== edgeId);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      'UPDATE board_edges SET deleted_at = $1, updated_at = $2, device_id = $3 WHERE id = $4',
      [deletedAt, deletedAt, deviceId, edgeId],
    );
  },

  async updateWorldMap(worldMap: WorldMap): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        current.worldMap = worldMap;
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO world_maps
        (id, book_id, name, bg_image_path, width, height, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         bg_image_path = excluded.bg_image_path,
         width = excluded.width,
         height = excluded.height,
         updated_at = excluded.updated_at,
         device_id = excluded.device_id`,
      [
        worldMap.id,
        worldMap.bookId,
        worldMap.name,
        worldMap.bgImagePath,
        worldMap.width,
        worldMap.height,
        worldMap.updatedAt,
        worldMap.deletedAt,
        worldMap.deviceId,
      ],
    );
  },

  async createMapPin(pin: MapPin): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        current.mapPins.push(pin);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO map_pins
        (id, map_id, entity_id, label, x, y, pin_type, description, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        pin.id,
        pin.mapId,
        pin.entityId,
        pin.label,
        pin.x,
        pin.y,
        pin.pinType,
        pin.description,
        pin.updatedAt,
        pin.deletedAt,
        pin.deviceId,
      ],
    );
  },

  async updateMapPin(pin: MapPin): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const idx = current.mapPins.findIndex((p) => p.id === pin.id);
        if (idx >= 0) {
          current.mapPins[idx] = pin;
          writeFallbackData(current);
        }
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `UPDATE map_pins
       SET entity_id = $1,
           label = $2,
           x = $3,
           y = $4,
           pin_type = $5,
           description = $6,
           updated_at = $7,
           device_id = $8
       WHERE id = $9`,
      [
        pin.entityId,
        pin.label,
        pin.x,
        pin.y,
        pin.pinType,
        pin.description,
        pin.updatedAt,
        pin.deviceId,
        pin.id,
      ],
    );
  },

  async softDeleteMapPin(
    pinId: string,
    deletedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const target = current.mapPins.find((p) => p.id === pinId);
        if (target) {
          pushFallbackTrash({
            id: target.id,
            kind: 'map_pin',
            bookId: current.book.id,
            title: target.label,
            subtitle: target.description || '世界地图图钉',
            deletedAt,
            payload: { ...target, deletedAt },
          });
        }
        current.mapPins = current.mapPins.filter((p) => p.id !== pinId);
        current.mapRoutes = current.mapRoutes.filter(
          (r) => r.fromPinId !== pinId && r.toPinId !== pinId,
        );
        for (const ch of current.chapters) {
          if (ch.primaryPinId === pinId) {
            ch.primaryPinId = null;
          }
        }
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      'UPDATE map_pins SET deleted_at = $1, updated_at = $2, device_id = $3 WHERE id = $4',
      [deletedAt, deletedAt, deviceId, pinId],
    );
    await db.execute(
      'UPDATE map_routes SET deleted_at = $1, updated_at = $2, device_id = $3 WHERE from_pin_id = $4 OR to_pin_id = $4',
      [deletedAt, deletedAt, deviceId, pinId],
    );
    await db.execute(
      'UPDATE chapters SET primary_pin_id = NULL, updated_at = $1, device_id = $2 WHERE primary_pin_id = $3',
      [deletedAt, deviceId, pinId],
    );
  },

  async createMapRoute(route: MapRoute): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        current.mapRoutes.push(route);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO map_routes
        (id, map_id, from_pin_id, to_pin_id, chapter_id, travel_note, style, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        route.id,
        route.mapId,
        route.fromPinId,
        route.toPinId,
        route.chapterId,
        route.travelNote,
        route.style,
        route.updatedAt,
        route.deletedAt,
        route.deviceId,
      ],
    );
  },

  async updateMapRoute(route: MapRoute): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const idx = current.mapRoutes.findIndex((r) => r.id === route.id);
        if (idx >= 0) {
          current.mapRoutes[idx] = route;
          writeFallbackData(current);
        }
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `UPDATE map_routes
       SET from_pin_id = $1,
           to_pin_id = $2,
           chapter_id = $3,
           travel_note = $4,
           style = $5,
           updated_at = $6,
           device_id = $7
       WHERE id = $8`,
      [
        route.fromPinId,
        route.toPinId,
        route.chapterId,
        route.travelNote,
        route.style,
        route.updatedAt,
        route.deviceId,
        route.id,
      ],
    );
  },

  async softDeleteMapRoute(
    routeId: string,
    deletedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        current.mapRoutes = current.mapRoutes.filter((r) => r.id !== routeId);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      'UPDATE map_routes SET deleted_at = $1, updated_at = $2, device_id = $3 WHERE id = $4',
      [deletedAt, deletedAt, deviceId, routeId],
    );
  },

  async createChapterSnapshot(snapshot: ChapterSnapshot): Promise<void> {
    if (!isTauriRuntime()) {
      const current = readFallbackData();
      if (current) {
        const list = current.chapterSnapshots ?? [];
        list.unshift(snapshot);
        current.chapterSnapshots = list.slice(0, 40);
        writeFallbackData(current);
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT OR REPLACE INTO chapter_snapshots
        (id, chapter_id, reason, content_json, created_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        snapshot.id,
        snapshot.chapterId,
        snapshot.reason,
        JSON.stringify(snapshot.contentJson),
        snapshot.createdAt,
        snapshot.deviceId,
      ],
    );
  },

  /**
   * 按 book.id 非破坏性安全 Upsert（绝不执行全局 DELETE，绝不影响书架上其他书目或历史快照）
   */
  async upsertBookWorkspace(data: BookWorkspaceData): Promise<void> {
    if (!isTauriRuntime()) {
      const lib = readFallbackLibrary();
      lib[data.book.id] = data;
      writeFallbackLibrary(lib);
      return;
    }

    const db = await getDb();
    const { book } = data;
    await db.execute(
      `INSERT INTO books
        (id, title, subtitle, daily_word_goal, theme, created_at, updated_at, deleted_at, device_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        subtitle = excluded.subtitle,
        daily_word_goal = excluded.daily_word_goal,
        theme = excluded.theme,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at,
        device_id = excluded.device_id`,
      [
        book.id,
        book.title,
        book.subtitle,
        book.dailyWordGoal,
        book.theme,
        book.createdAt,
        book.updatedAt,
        book.deletedAt,
        book.deviceId,
      ],
    );

    const validChapterIds = new Set<string>();
    for (const ch of data.chapters) {
      if (ch.bookId !== book.id) continue;
      validChapterIds.add(ch.id);
      await db.execute(
        `INSERT INTO chapters
          (id, book_id, volume_name, title, summary, content_json, word_count, order_index, primary_pin_id, created_at, updated_at, deleted_at, device_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT(id) DO UPDATE SET
          volume_name = excluded.volume_name,
          title = excluded.title,
          summary = excluded.summary,
          content_json = excluded.content_json,
          word_count = excluded.word_count,
          order_index = excluded.order_index,
          primary_pin_id = excluded.primary_pin_id,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at,
          device_id = excluded.device_id`,
        [
          ch.id,
          book.id,
          ch.volumeName,
          ch.title,
          ch.summary,
          JSON.stringify(ch.contentJson),
          ch.wordCount,
          ch.orderIndex,
          ch.primaryPinId,
          ch.createdAt,
          ch.updatedAt,
          ch.deletedAt,
          ch.deviceId,
        ],
      );
    }

    const validEntityIds = new Set<string>();
    for (const ent of data.entities) {
      if (ent.bookId !== book.id) continue;
      validEntityIds.add(ent.id);
      await db.execute(
        `INSERT INTO entities
          (id, book_id, kind, name, aliases_json, summary, details_md, tags_json, created_at, updated_at, deleted_at, device_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT(id) DO UPDATE SET
          kind = excluded.kind,
          name = excluded.name,
          aliases_json = excluded.aliases_json,
          summary = excluded.summary,
          details_md = excluded.details_md,
          tags_json = excluded.tags_json,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at,
          device_id = excluded.device_id`,
        [
          ent.id,
          book.id,
          ent.kind,
          ent.name,
          JSON.stringify(ent.aliases),
          ent.summary,
          ent.detailsMd,
          JSON.stringify(ent.tags),
          ent.createdAt,
          ent.updatedAt,
          ent.deletedAt,
          ent.deviceId,
        ],
      );
    }

    for (const fs of data.foreshadowings) {
      if (fs.bookId !== book.id) continue;
      const plantedId =
        fs.plantedChapterId && validChapterIds.has(fs.plantedChapterId)
          ? fs.plantedChapterId
          : null;
      const resolvedId =
        fs.resolvedChapterId && validChapterIds.has(fs.resolvedChapterId)
          ? fs.resolvedChapterId
          : null;
      await db.execute(
        `INSERT INTO foreshadowings
          (id, book_id, title, excerpt, status, planted_chapter_id, resolved_chapter_id, linked_entity_ids_json, note, created_at, updated_at, deleted_at, device_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          excerpt = excluded.excerpt,
          status = excluded.status,
          planted_chapter_id = excluded.planted_chapter_id,
          resolved_chapter_id = excluded.resolved_chapter_id,
          linked_entity_ids_json = excluded.linked_entity_ids_json,
          note = excluded.note,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at,
          device_id = excluded.device_id`,
        [
          fs.id,
          book.id,
          fs.title,
          fs.excerpt,
          fs.status,
          plantedId,
          resolvedId,
          JSON.stringify(fs.linkedEntityIds),
          fs.note,
          fs.createdAt,
          fs.updatedAt,
          fs.deletedAt,
          fs.deviceId,
        ],
      );
    }

    if (data.worldMap && data.worldMap.bookId === book.id) {
      const wm = data.worldMap;
      await db.execute(
        `INSERT INTO world_maps
          (id, book_id, name, bg_image_path, width, height, updated_at, deleted_at, device_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          bg_image_path = excluded.bg_image_path,
          width = excluded.width,
          height = excluded.height,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at,
          device_id = excluded.device_id`,
        [
          wm.id,
          book.id,
          wm.name,
          wm.bgImagePath,
          wm.width,
          wm.height,
          wm.updatedAt,
          wm.deletedAt,
          wm.deviceId,
        ],
      );

      const validPinIds = new Set<string>();
      for (const pin of data.mapPins) {
        if (pin.mapId !== wm.id) continue;
        validPinIds.add(pin.id);
        const safeEntityId =
          pin.entityId && validEntityIds.has(pin.entityId)
            ? pin.entityId
            : null;
        await db.execute(
          `INSERT INTO map_pins
            (id, map_id, entity_id, label, x, y, pin_type, description, updated_at, deleted_at, device_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT(id) DO UPDATE SET
            entity_id = excluded.entity_id,
            label = excluded.label,
            x = excluded.x,
            y = excluded.y,
            pin_type = excluded.pin_type,
            description = excluded.description,
            updated_at = excluded.updated_at,
            deleted_at = excluded.deleted_at,
            device_id = excluded.device_id`,
          [
            pin.id,
            wm.id,
            safeEntityId,
            pin.label,
            pin.x,
            pin.y,
            pin.pinType,
            pin.description,
            pin.updatedAt,
            pin.deletedAt,
            pin.deviceId,
          ],
        );
      }

      for (const route of data.mapRoutes) {
        if (
          route.mapId !== wm.id ||
          !validPinIds.has(route.fromPinId) ||
          !validPinIds.has(route.toPinId)
        ) {
          continue;
        }
        const safeChId =
          route.chapterId && validChapterIds.has(route.chapterId)
            ? route.chapterId
            : null;
        await db.execute(
          `INSERT INTO map_routes
            (id, map_id, from_pin_id, to_pin_id, chapter_id, travel_note, style, updated_at, deleted_at, device_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT(id) DO UPDATE SET
            from_pin_id = excluded.from_pin_id,
            to_pin_id = excluded.to_pin_id,
            chapter_id = excluded.chapter_id,
            travel_note = excluded.travel_note,
            style = excluded.style,
            updated_at = excluded.updated_at,
            deleted_at = excluded.deleted_at,
            device_id = excluded.device_id`,
          [
            route.id,
            wm.id,
            route.fromPinId,
            route.toPinId,
            safeChId,
            route.travelNote,
            route.style,
            route.updatedAt,
            route.deletedAt,
            route.deviceId,
          ],
        );
      }
    }

    const validNodeIds = new Set<string>();
    for (const node of data.boardNodes) {
      if (node.bookId !== book.id) continue;
      validNodeIds.add(node.id);
      await db.execute(
        `INSERT INTO board_nodes
          (id, book_id, ref_type, ref_id, x, y, collapsed, updated_at, deleted_at, device_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT(id) DO UPDATE SET
          ref_type = excluded.ref_type,
          ref_id = excluded.ref_id,
          x = excluded.x,
          y = excluded.y,
          collapsed = excluded.collapsed,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at,
          device_id = excluded.device_id`,
        [
          node.id,
          book.id,
          node.refType,
          node.refId,
          node.x,
          node.y,
          node.collapsed ? 1 : 0,
          node.updatedAt,
          node.deletedAt,
          node.deviceId,
        ],
      );
    }

    for (const edge of data.boardEdges) {
      if (
        edge.bookId !== book.id ||
        !validNodeIds.has(edge.sourceNodeId) ||
        !validNodeIds.has(edge.targetNodeId)
      ) {
        continue;
      }
      await db.execute(
        `INSERT INTO board_edges
          (id, book_id, source_node_id, target_node_id, label, line_style, updated_at, deleted_at, device_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT(id) DO UPDATE SET
          source_node_id = excluded.source_node_id,
          target_node_id = excluded.target_node_id,
          label = excluded.label,
          line_style = excluded.line_style,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at,
          device_id = excluded.device_id`,
        [
          edge.id,
          book.id,
          edge.sourceNodeId,
          edge.targetNodeId,
          edge.label,
          edge.lineStyle,
          edge.updatedAt,
          edge.deletedAt,
          edge.deviceId,
        ],
      );
    }

    for (const snap of data.chapterSnapshots ?? []) {
      if (!validChapterIds.has(snap.chapterId)) continue;
      await db.execute(
        `INSERT OR IGNORE INTO chapter_snapshots
          (id, chapter_id, reason, content_json, created_at, device_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          snap.id,
          snap.chapterId,
          snap.reason,
          JSON.stringify(snap.contentJson),
          snap.createdAt,
          snap.deviceId,
        ],
      );
    }
  },

  /**
   * 兼容旧调用：仅更新目标书目，绝不清空书架上的其他书籍！
   */
  async replaceFullWorkspace(data: BookWorkspaceData): Promise<void> {
    if (!isTauriRuntime()) {
      writeFallbackData(data);
      return;
    }
    await this.upsertBookWorkspace(data);
  },

  async listTrashItems(bookId: string): Promise<TrashItem[]> {
    if (!isTauriRuntime()) {
      return readFallbackTrash()
        .filter((item) => item.kind === 'book' || item.bookId === bookId)
        .map(({ id, kind, bookId: bid, title, subtitle, deletedAt }) => ({
          id,
          kind,
          bookId: bid,
          title,
          subtitle,
          deletedAt,
        }))
        .sort((a, b) => b.deletedAt - a.deletedAt);
    }

    const db = await getDb();
    const [books, chapters, entities, foreshadows, pins] = await Promise.all([
      db.select<BookRow[]>(
        'SELECT * FROM books WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC',
      ),
      db.select<ChapterRow[]>(
        'SELECT * FROM chapters WHERE book_id = $1 AND deleted_at IS NOT NULL ORDER BY deleted_at DESC',
        [bookId],
      ),
      db.select<EntityRow[]>(
        'SELECT * FROM entities WHERE book_id = $1 AND deleted_at IS NOT NULL ORDER BY deleted_at DESC',
        [bookId],
      ),
      db.select<ForeshadowingRow[]>(
        'SELECT * FROM foreshadowings WHERE book_id = $1 AND deleted_at IS NOT NULL ORDER BY deleted_at DESC',
        [bookId],
      ),
      db.select<Array<MapPinRow & { book_id: string }>>(
        `SELECT mp.*, wm.book_id FROM map_pins mp
         INNER JOIN world_maps wm ON wm.id = mp.map_id
         WHERE wm.book_id = $1 AND mp.deleted_at IS NOT NULL
         ORDER BY mp.deleted_at DESC`,
        [bookId],
      ),
    ]);

    const items: TrashItem[] = [];
    for (const b of books) {
      items.push({
        id: b.id,
        kind: 'book',
        bookId: b.id,
        title: `《${b.title}》`,
        subtitle: b.subtitle || '完整书籍工程',
        deletedAt: b.deleted_at ?? b.updated_at,
      });
    }
    for (const c of chapters) {
      items.push({
        id: c.id,
        kind: 'chapter',
        bookId: c.book_id,
        title: c.title || '未命名章节',
        subtitle: `${c.volume_name} · ${c.word_count} 字`,
        deletedAt: c.deleted_at ?? c.updated_at,
      });
    }
    for (const e of entities) {
      const label =
        e.kind === 'character' ? '角色' : e.kind === 'location' ? '地点' : '设定';
      items.push({
        id: e.id,
        kind: 'entity',
        bookId: e.book_id,
        title: `${label} · ${e.name}`,
        subtitle: e.summary || e.details_md.slice(0, 48),
        deletedAt: e.deleted_at ?? e.updated_at,
      });
    }
    for (const f of foreshadows) {
      items.push({
        id: f.id,
        kind: 'foreshadowing',
        bookId: f.book_id,
        title: f.title,
        subtitle: f.excerpt.slice(0, 48),
        deletedAt: f.deleted_at ?? f.updated_at,
      });
    }
    for (const p of pins) {
      items.push({
        id: p.id,
        kind: 'map_pin',
        bookId: p.book_id,
        title: p.label,
        subtitle: p.description || '世界地图图钉',
        deletedAt: p.deleted_at ?? p.updated_at,
      });
    }

    return items.sort((a, b) => b.deletedAt - a.deletedAt);
  },

  async restoreTrashItem(
    kind: TrashItemKind,
    id: string,
    updatedAt: number,
    deviceId: string,
  ): Promise<void> {
    if (!isTauriRuntime()) {
      const list = readFallbackTrash();
      const target = list.find((item) => item.kind === kind && item.id === id);
      if (!target) return;

      if (kind === 'book') {
        const lib = readFallbackLibrary();
        const restored = target.payload as BookWorkspaceData;
        restored.book.deletedAt = null;
        restored.book.updatedAt = updatedAt;
        restored.book.deviceId = deviceId;
        lib[restored.book.id] = restored;
        writeFallbackLibrary(lib);
      } else {
        const current = readFallbackData(target.bookId);
        if (current) {
          if (kind === 'chapter') {
            const ch = target.payload as Chapter;
            current.chapters.push({
              ...ch,
              deletedAt: null,
              updatedAt,
              deviceId,
            });
          } else if (kind === 'entity') {
            const ent = target.payload as Entity;
            current.entities.push({
              ...ent,
              deletedAt: null,
              updatedAt,
              deviceId,
            });
          } else if (kind === 'foreshadowing') {
            const fs = target.payload as Foreshadowing;
            current.foreshadowings.push({
              ...fs,
              deletedAt: null,
              updatedAt,
              deviceId,
            });
          } else if (kind === 'map_pin') {
            const pin = target.payload as MapPin;
            current.mapPins.push({
              ...pin,
              deletedAt: null,
              updatedAt,
              deviceId,
            });
          }
          writeFallbackData(current);
        }
      }

      writeFallbackTrash(
        list.filter((item) => !(item.kind === kind && item.id === id)),
      );
      return;
    }

    if (kind === 'stage') return;
    const db = await getDb();
    const tableByKind: Record<Exclude<TrashItemKind, 'stage'>, string> = {
      book: 'books',
      chapter: 'chapters',
      entity: 'entities',
      foreshadowing: 'foreshadowings',
      map_pin: 'map_pins',
    };
    const table = tableByKind[kind];
    await db.execute(
      `UPDATE ${table} SET deleted_at = NULL, updated_at = $1, device_id = $2 WHERE id = $3`,
      [updatedAt, deviceId, id],
    );

    if (kind === 'entity' || kind === 'foreshadowing') {
      await db.execute(
        'UPDATE board_nodes SET deleted_at = NULL, updated_at = $1, device_id = $2 WHERE ref_type = $3 AND ref_id = $4',
        [updatedAt, deviceId, kind, id],
      );
    }
  },

  async purgeTrashItem(kind: TrashItemKind, id: string): Promise<void> {
    if (!isTauriRuntime()) {
      const next = readFallbackTrash().filter(
        (item) => !(item.kind === kind && item.id === id),
      );
      writeFallbackTrash(next);
      return;
    }

    if (kind === 'stage') return;
    const db = await getDb();
    const tableByKind: Record<Exclude<TrashItemKind, 'stage'>, string> = {
      book: 'books',
      chapter: 'chapters',
      entity: 'entities',
      foreshadowing: 'foreshadowings',
      map_pin: 'map_pins',
    };
    await db.execute(`DELETE FROM ${tableByKind[kind]} WHERE id = $1`, [id]);
  },

  async emptyTrash(bookId: string): Promise<void> {
    if (!isTauriRuntime()) {
      const remaining = readFallbackTrash().filter(
        (item) => item.kind !== 'book' && item.bookId !== bookId,
      );
      writeFallbackTrash(remaining);
      return;
    }

    const db = await getDb();
    await db.execute(
      'DELETE FROM board_edges WHERE book_id = $1 AND deleted_at IS NOT NULL',
      [bookId],
    );
    await db.execute(
      'DELETE FROM board_nodes WHERE book_id = $1 AND deleted_at IS NOT NULL',
      [bookId],
    );
    await db.execute(
      `DELETE FROM map_routes WHERE deleted_at IS NOT NULL AND map_id IN (SELECT id FROM world_maps WHERE book_id = $1)`,
      [bookId],
    );
    await db.execute(
      `DELETE FROM map_pins WHERE deleted_at IS NOT NULL AND map_id IN (SELECT id FROM world_maps WHERE book_id = $1)`,
      [bookId],
    );
    await db.execute(
      'DELETE FROM foreshadowings WHERE book_id = $1 AND deleted_at IS NOT NULL',
      [bookId],
    );
    await db.execute(
      'DELETE FROM entities WHERE book_id = $1 AND deleted_at IS NOT NULL',
      [bookId],
    );
    await db.execute(
      'DELETE FROM chapters WHERE book_id = $1 AND deleted_at IS NOT NULL',
      [bookId],
    );
    await db.execute('DELETE FROM books WHERE deleted_at IS NOT NULL');
  },
};
