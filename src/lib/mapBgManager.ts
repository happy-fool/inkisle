import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from '@/lib/device';

const IDB_NAME = 'inkisle_map_bg_db';
const IDB_STORE = 'backgrounds';

interface StoredBgRecord {
  key: string;
  mimeType: string;
  buffer: ArrayBuffer;
}

function guessMimeType(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/png';
}

function openMapIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('无法打开底图缓存'));
  });
}

async function idbPut(record: StoredBgRecord): Promise<void> {
  const db = await openMapIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('保存底图缓存失败'));
  });
}

async function idbGet(key: string): Promise<StoredBgRecord | null> {
  const db = await openMapIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () =>
      resolve((req.result as StoredBgRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('读取底图缓存失败'));
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openMapIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('删除底图缓存失败'));
  });
}

export const mapBgManager = {
  async saveBackgroundFile(
    mapId: string,
    file: File,
  ): Promise<{ relativePath: string; objectUrl: string }> {
    const lower = file.name.toLowerCase();
    if (!/\.(png|svg|jpg|jpeg|webp)$/.test(lower)) {
      throw new Error('仅支持导入 PNG / SVG / JPG / WEBP 格式的世界地图底图');
    }

    const buffer = await file.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new Error('选择的底图文件为空');
    }

    const ext = lower.split('.').pop() ?? 'png';
    const fileName = `${mapId}_bg_${Date.now()}.${ext}`;
    const mimeType = file.type || guessMimeType(fileName);

    let relativePath: string;
    if (isTauriRuntime()) {
      const bytes = Array.from(new Uint8Array(buffer));
      relativePath = await invoke<string>('save_map_bg', {
        fileName,
        bytes,
      });
    } else {
      relativePath = `maps/${fileName}`;
      if (typeof window !== 'undefined' && 'indexedDB' in window) {
        await idbPut({
          key: relativePath,
          mimeType,
          buffer: buffer.slice(0),
        });
      }
    }

    const blob = new Blob([buffer], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    return { relativePath, objectUrl };
  },

  async loadBackgroundObjectUrl(relativePath: string): Promise<string | null> {
    if (!relativePath) return null;

    if (isTauriRuntime()) {
      try {
        const bytes = await invoke<number[]>('read_map_bg', { relativePath });
        const u8 = new Uint8Array(bytes);
        const blob = new Blob([u8], { type: guessMimeType(relativePath) });
        return URL.createObjectURL(blob);
      } catch {
        return null;
      }
    }

    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      return null;
    }

    try {
      const record = await idbGet(relativePath);
      if (!record) return null;
      const blob = new Blob([record.buffer], { type: record.mimeType });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  },

  async deleteBackgroundFile(relativePath: string): Promise<void> {
    if (!relativePath) return;
    if (isTauriRuntime()) {
      try {
        await invoke('delete_map_bg', { relativePath });
      } catch {
        // 忽略不存在文件
      }
      return;
    }
    if (typeof window !== 'undefined' && 'indexedDB' in window) {
      try {
        await idbDelete(relativePath);
      } catch {
        // 忽略清理异常
      }
    }
  },
};
