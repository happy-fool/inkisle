import { createId } from '@/lib/device';
import type { BookWorkspaceData } from '@/types/schema';

export interface SyncBookAddedItem {
  bookId: string;
  title: string;
  chapterCount: number;
  totalWords: number;
  entityCount: number;
  foreshadowCount: number;
}

export type SyncChapterAction =
  | 'added'
  | 'updated_from_remote'
  | 'conflict_take_remote'
  | 'conflict_keep_local'
  | 'protected_empty';

export interface SyncChapterDiffItem {
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  action: SyncChapterAction;
  localWords: number;
  remoteWords: number;
  wordDelta: number;
}

export interface SyncDiffReport {
  id: string;
  senderDeviceName: string;
  receivedAt: number;
  appliedAt?: number;
  hasMeaningfulChanges: boolean;
  addedBooks: SyncBookAddedItem[];
  chapterDiffs: SyncChapterDiffItem[];
  entityAdded: number;
  entityUpdated: number;
  foreshadowAdded: number;
  foreshadowUpdated: number;
  boardNodesDelta: number;
  boardEdgesDelta: number;
  mapPinsDelta: number;
  mapRoutesDelta: number;
  potentialConflicts: number;
  kvKeysUpdated: number;
}

function countLwwDelta<T extends { id: string; updatedAt: number }>(
  localItems: T[],
  incomingItems: T[],
  predicate: (item: T) => boolean,
): { added: number; updated: number } {
  const localMap = new Map(localItems.map((item) => [item.id, item]));
  let added = 0;
  let updated = 0;
  for (const inc of incomingItems) {
    if (!predicate(inc)) continue;
    const loc = localMap.get(inc.id);
    if (!loc) {
      added += 1;
    } else if (inc.updatedAt > loc.updatedAt) {
      updated += 1;
    }
  }
  return { added, updated };
}

export function computeSyncDiffReport(
  localBooks: BookWorkspaceData[],
  incomingBooks: BookWorkspaceData[],
  senderDeviceName: string,
  kvBundle?: Record<string, unknown>,
): SyncDiffReport {
  const localById = new Map(localBooks.map((ws) => [ws.book.id, ws]));
  const hasRealLocalBook = localBooks.some(
    (ws) => ws.book.id !== 'book_tide_and_ash',
  );

  const addedBooks: SyncBookAddedItem[] = [];
  const chapterDiffs: SyncChapterDiffItem[] = [];
  let entityAdded = 0;
  let entityUpdated = 0;
  let foreshadowAdded = 0;
  let foreshadowUpdated = 0;
  let boardNodesDelta = 0;
  let boardEdgesDelta = 0;
  let mapPinsDelta = 0;
  let mapRoutesDelta = 0;
  let potentialConflicts = 0;

  for (const incWs of incomingBooks) {
    if (!incWs?.book?.id) continue;
    const bookId = incWs.book.id;
    const localWs = localById.get(bookId);

    if (!localWs) {
      const isDefaultDemo =
        bookId === 'book_tide_and_ash' &&
        incWs.book.title === '潮汐与灰烬' &&
        incWs.chapters.length <= 4;
      if (isDefaultDemo && hasRealLocalBook) {
        continue;
      }
      addedBooks.push({
        bookId,
        title: incWs.book.title,
        chapterCount: incWs.chapters.length,
        totalWords: incWs.chapters.reduce((sum, ch) => sum + ch.wordCount, 0),
        entityCount: incWs.entities.length,
        foreshadowCount: incWs.foreshadowings.length,
      });
      continue;
    }

    const localChapters = new Map(localWs.chapters.map((c) => [c.id, c]));
    for (const incCh of incWs.chapters) {
      if (incCh.bookId !== bookId) continue;
      const locCh = localChapters.get(incCh.id);
      if (!locCh) {
        chapterDiffs.push({
          bookId,
          bookTitle: localWs.book.title,
          chapterId: incCh.id,
          chapterTitle: incCh.title,
          action: 'added',
          localWords: 0,
          remoteWords: incCh.wordCount,
          wordDelta: incCh.wordCount,
        });
        continue;
      }
      const localStr = JSON.stringify(locCh.contentJson);
      const incStr = JSON.stringify(incCh.contentJson);
      const contentDiffers = localStr !== incStr;
      const metaDiffers =
        locCh.title !== incCh.title ||
        locCh.volumeName !== incCh.volumeName ||
        locCh.summary !== incCh.summary ||
        locCh.orderIndex !== incCh.orderIndex ||
        locCh.primaryPinId !== incCh.primaryPinId;
      if (!contentDiffers && !metaDiffers) continue;

      if (locCh.wordCount > 0 && incCh.wordCount === 0 && contentDiffers) {
        chapterDiffs.push({
          bookId,
          bookTitle: localWs.book.title,
          chapterId: incCh.id,
          chapterTitle: locCh.title,
          action: 'protected_empty',
          localWords: locCh.wordCount,
          remoteWords: 0,
          wordDelta: 0,
        });
        continue;
      }

      if (contentDiffers) {
        const incomingWins = incCh.updatedAt > locCh.updatedAt;
        const bothNonEmpty = locCh.wordCount > 0 && incCh.wordCount > 0;
        if (bothNonEmpty) {
          potentialConflicts += 1;
        }
        chapterDiffs.push({
          bookId,
          bookTitle: localWs.book.title,
          chapterId: incCh.id,
          chapterTitle: incomingWins ? incCh.title : locCh.title,
          action: incomingWins
            ? bothNonEmpty
              ? 'conflict_take_remote'
              : 'updated_from_remote'
            : 'conflict_keep_local',
          localWords: locCh.wordCount,
          remoteWords: incCh.wordCount,
          wordDelta: incCh.wordCount - locCh.wordCount,
        });
      } else if (incCh.updatedAt > locCh.updatedAt) {
        chapterDiffs.push({
          bookId,
          bookTitle: localWs.book.title,
          chapterId: incCh.id,
          chapterTitle: incCh.title,
          action: 'updated_from_remote',
          localWords: locCh.wordCount,
          remoteWords: incCh.wordCount,
          wordDelta: incCh.wordCount - locCh.wordCount,
        });
      }
    }

    const entD = countLwwDelta(
      localWs.entities,
      incWs.entities,
      (e) => e.bookId === bookId,
    );
    entityAdded += entD.added;
    entityUpdated += entD.updated;

    const fsD = countLwwDelta(
      localWs.foreshadowings,
      incWs.foreshadowings,
      (f) => f.bookId === bookId,
    );
    foreshadowAdded += fsD.added;
    foreshadowUpdated += fsD.updated;

    const bnD = countLwwDelta(
      localWs.boardNodes,
      incWs.boardNodes,
      (n) => n.bookId === bookId,
    );
    boardNodesDelta += bnD.added + bnD.updated;

    const beD = countLwwDelta(
      localWs.boardEdges,
      incWs.boardEdges,
      (e) => e.bookId === bookId,
    );
    boardEdgesDelta += beD.added + beD.updated;

    const mapId = incWs.worldMap?.id ?? localWs.worldMap?.id ?? '';
    if (mapId) {
      const pinD = countLwwDelta(
        localWs.mapPins,
        incWs.mapPins,
        (p) => p.mapId === mapId,
      );
      mapPinsDelta += pinD.added + pinD.updated;
      const routeD = countLwwDelta(
        localWs.mapRoutes,
        incWs.mapRoutes,
        (r) => r.mapId === mapId,
      );
      mapRoutesDelta += routeD.added + routeD.updated;
    }
  }

  const kvKeysUpdated = kvBundle ? Object.keys(kvBundle).length : 0;
  const actionableChapters = chapterDiffs.filter(
    (c) => c.action !== 'protected_empty',
  );
  const hasMeaningfulChanges =
    addedBooks.length > 0 ||
    actionableChapters.length > 0 ||
    entityAdded > 0 ||
    entityUpdated > 0 ||
    foreshadowAdded > 0 ||
    foreshadowUpdated > 0 ||
    boardNodesDelta > 0 ||
    boardEdgesDelta > 0 ||
    mapPinsDelta > 0 ||
    mapRoutesDelta > 0;

  return {
    id: createId('sdiff'),
    senderDeviceName,
    receivedAt: Date.now(),
    hasMeaningfulChanges,
    addedBooks,
    chapterDiffs,
    entityAdded,
    entityUpdated,
    foreshadowAdded,
    foreshadowUpdated,
    boardNodesDelta,
    boardEdgesDelta,
    mapPinsDelta,
    mapRoutesDelta,
    potentialConflicts,
    kvKeysUpdated,
  };
}

export function formatSyncDiffBrief(report: SyncDiffReport): string {
  const parts: string[] = [];
  if (report.addedBooks.length > 0) {
    const titles = report.addedBooks.map((b) => `《${b.title}》`).join('、');
    parts.push(`新增书目 ${titles}`);
  }
  const chChanged = report.chapterDiffs.filter(
    (c) => c.action !== 'protected_empty',
  );
  if (chChanged.length > 0) {
    const netDelta = chChanged.reduce((s, c) => s + c.wordDelta, 0);
    const deltaLabel =
      netDelta > 0 ? `+${netDelta}字` : netDelta < 0 ? `${netDelta}字` : '字数不变';
    parts.push(`章节 ${chChanged.length} 处(${deltaLabel})`);
  }
  if (report.entityAdded > 0 || report.entityUpdated > 0) {
    const segs: string[] = [];
    if (report.entityAdded > 0) segs.push(`+${report.entityAdded}`);
    if (report.entityUpdated > 0) segs.push(`改${report.entityUpdated}`);
    parts.push(`设定 ${segs.join('/')}`);
  }
  if (report.foreshadowAdded > 0 || report.foreshadowUpdated > 0) {
    parts.push(`伏笔 ${report.foreshadowAdded + report.foreshadowUpdated} 处`);
  }
  const boardTotal = report.boardNodesDelta + report.boardEdgesDelta;
  if (boardTotal > 0) {
    parts.push(`白板 ${boardTotal} 处`);
  }
  const mapTotal = report.mapPinsDelta + report.mapRoutesDelta;
  if (mapTotal > 0) {
    parts.push(`地图 ${mapTotal} 处`);
  }
  if (report.potentialConflicts > 0) {
    parts.push(`冲突快照 ${report.potentialConflicts} 份`);
  }
  return parts.length > 0 ? parts.join(' · ') : '扩展配置已同步';
}
