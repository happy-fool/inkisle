import { getDb } from '@/db/connection';
import { isTauriRuntime } from '@/lib/device';

const pendingWriteTimers = new Map<string, ReturnType<typeof setTimeout>>();
const pending = new Map<string, string>();
const writing = new Map<string, Promise<void>>();
const overflow = new Map<string, string>();
const revisions = new Map<string, number>();

function mirror(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
    overflow.delete(key);
  } catch {
    // 超出 localStorage 容量的地图仍可由本次会话同步，桌面版另有 SQLite。
    overflow.set(key, value);
  }
}

/**
 * 同步读取本地镜像（保证首屏 0ms 渲染），桌面端随后会由 SQLite 权威数据校正。
 */
export function readKvSync<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = overflow.get(key) ?? window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * 写入本地镜像并防抖落库至 SQLite `app_kv` 表（桌面端权威持久化，兼顾 SSD 护盘）。
 */
export function writeKv<T>(key: string, value: T, debounceMs = 1200): void {
  const serialized = JSON.stringify(value);
  if (typeof window !== 'undefined') mirror(key, serialized);

  if (!isTauriRuntime()) return;

  revisions.set(key, (revisions.get(key) ?? 0) + 1);
  const existing = pendingWriteTimers.get(key);
  if (existing) clearTimeout(existing);

  pending.set(key, serialized);
  if (debounceMs <= 0) void flushKey(key);
  else pendingWriteTimers.set(key, setTimeout(() => void flushKey(key), debounceMs));
}

async function flushKey(key: string): Promise<void> {
  clearTimeout(pendingWriteTimers.get(key));
  pendingWriteTimers.delete(key);
  const serialized = pending.get(key);
  if (serialized === undefined) return;
  const previous = writing.get(key);
  const task = (async () => {
    if (previous) await previous;
    if (pending.get(key) !== serialized) return;
    try {
      const db = await getDb();
      await db.execute(
        `INSERT INTO app_kv (key, value_json, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json, updated_at = excluded.updated_at`,
        [key, serialized, Date.now()],
      );
      if (pending.get(key) === serialized) pending.delete(key);
    } catch {
      // 保留最新镜像，下一次保存或进入后台时重试。
      console.warn('墨屿扩展数据尚未写入 SQLite', key);
    }
  })();
  writing.set(key, task);
  await task;
  if (writing.get(key) === task) writing.delete(key);
}

export async function flushKvWrites(): Promise<void> {
  await Promise.all(Array.from(pending.keys(), flushKey));
}

/**
 * 从 SQLite `app_kv` 表读取最新权威记录（如库内尚无记录但 localStorage 有旧数据，则自动迁移入库）。
 */
export async function loadKvFromSqlite<T>(key: string): Promise<T | null> {
  if (!isTauriRuntime()) return null;
  try {
    if (pending.has(key)) return readKvSync<T | null>(key, null);
    const revision = revisions.get(key);
    const db = await getDb();
    const rows = await db.select<Array<{ value_json: string }>>(
      'SELECT value_json FROM app_kv WHERE key = $1 LIMIT 1',
      [key],
    );
    if (revisions.get(key) !== revision) return readKvSync<T | null>(key, null);
    const first = rows[0];
    if (first && first.value_json) {
      if (typeof window !== 'undefined') {
        mirror(key, first.value_json);
      }
      return JSON.parse(first.value_json) as T;
    }

    // 首次升级：若 localStorage 已有旧数据，自动迁移写入 SQLite
    if (typeof window !== 'undefined') {
      const legacy = window.localStorage.getItem(key);
      if (legacy) {
        await db.execute(
          `INSERT OR IGNORE INTO app_kv (key, value_json, updated_at) VALUES ($1, $2, $3)`,
          [key, legacy, Date.now()],
        );
        return readKvSync<T | null>(key, null);
      }
    }
    return null;
  } catch {
    return null;
  }
}
