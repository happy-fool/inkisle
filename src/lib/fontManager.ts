import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from '@/lib/device';

export interface StoredFontMeta {
  fileName: string;
  familyName: string;
  format: string;
  sizeBytes: number;
}

export interface FontPreset {
  id: 'serif' | 'sans' | 'kai' | 'fangsong';
  label: string;
  subtitle: string;
  stack: string;
}

export const BUILTIN_FONT_PRESETS: readonly FontPreset[] = [
  {
    id: 'serif',
    label: '书卷宋体',
    subtitle: '经典文学衬线',
    stack:
      '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif',
  },
  {
    id: 'sans',
    label: '现代黑体',
    subtitle: '利落清晰无衬线',
    stack:
      '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif',
  },
  {
    id: 'kai',
    label: '楷韵手书',
    subtitle: '温润纸墨楷体',
    stack:
      '"LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "BiauKai", "Noto Serif SC", serif',
  },
  {
    id: 'fangsong',
    label: '清雅仿宋',
    subtitle: '疏朗古籍韵味',
    stack:
      '"STFangsong", "FangSong", "FangSong_GB2312", "Noto Serif SC", Georgia, serif',
  },
] as const;

const IDB_NAME = 'inkisle_custom_fonts_db';
const IDB_STORE = 'fonts';

interface BrowserStoredFont extends StoredFontMeta {
  buffer: ArrayBuffer;
}

const registeredFamilies = new Set<string>();

export function quoteFontFamily(name: string): string {
  const escaped = name.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

export function makeImportedCssFamily(fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/, '').trim() || 'CustomFont';
  return `InkIsleExt_${stem}`;
}

export async function registerFontBuffer(
  cssFamily: string,
  buffer: ArrayBuffer,
): Promise<void> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') {
    return;
  }
  if (registeredFamilies.has(cssFamily)) {
    return;
  }
  const fontFace = new FontFace(cssFamily, buffer);
  const loaded = await fontFace.load();
  document.fonts.add(loaded);
  registeredFamilies.add(cssFamily);
}

function openFontIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'fileName' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('无法打开浏览器字体缓存'));
  });
}

async function idbListFonts(): Promise<BrowserStoredFont[]> {
  const db = await openFontIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).getAll();
    req.onsuccess = () => resolve((req.result as BrowserStoredFont[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('读取字体缓存失败'));
  });
}

async function idbSaveFont(record: BrowserStoredFont): Promise<void> {
  const db = await openFontIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('保存字体缓存失败'));
  });
}

async function idbDeleteFont(fileName: string): Promise<void> {
  const db = await openFontIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(fileName);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('删除字体缓存失败'));
  });
}

export const fontManager = {
  async loadAllImportedFonts(): Promise<StoredFontMeta[]> {
    if (isTauriRuntime()) {
      const list = await invoke<StoredFontMeta[]>('list_custom_fonts');
      await Promise.all(
        list.map(async (meta) => {
          try {
            const bytes = await invoke<number[]>('read_custom_font', {
              fileName: meta.fileName,
            });
            const u8 = new Uint8Array(bytes);
            await registerFontBuffer(
              makeImportedCssFamily(meta.fileName),
              u8.buffer,
            );
          } catch {
            // 单个损坏字体不阻塞主流程
          }
        }),
      );
      return list;
    }

    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      return [];
    }

    const records = await idbListFonts();
    await Promise.all(
      records.map(async (rec) => {
        try {
          await registerFontBuffer(
            makeImportedCssFamily(rec.fileName),
            rec.buffer,
          );
        } catch {
          // 忽略无法解析的缓存字体
        }
      }),
    );

    return records
      .map(({ fileName, familyName, format, sizeBytes }) => ({
        fileName,
        familyName,
        format,
        sizeBytes,
      }))
      .sort((a, b) => a.familyName.localeCompare(b.familyName));
  },

  async importFontFile(file: File): Promise<StoredFontMeta> {
    const extMatch = file.name.toLowerCase().match(/\.(ttf|otf|woff|woff2)$/);
    if (!extMatch) {
      throw new Error('仅支持 .ttf、.otf、.woff、.woff2 格式的外部字体文件');
    }

    const arrayBuffer = await file.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      throw new Error('选择的字体文件为空');
    }

    let meta: StoredFontMeta;
    if (isTauriRuntime()) {
      const bytes = Array.from(new Uint8Array(arrayBuffer));
      meta = await invoke<StoredFontMeta>('save_custom_font', {
        fileName: file.name,
        bytes,
      });
    } else {
      const format = extMatch[1] ?? 'ttf';
      const familyName = file.name.replace(/\.[^.]+$/, '').trim() || '自定义字体';
      meta = {
        fileName: file.name,
        familyName,
        format,
        sizeBytes: arrayBuffer.byteLength,
      };
      if (typeof window !== 'undefined' && 'indexedDB' in window) {
        await idbSaveFont({ ...meta, buffer: arrayBuffer.slice(0) });
      }
    }

    await registerFontBuffer(
      makeImportedCssFamily(meta.fileName),
      arrayBuffer.slice(0),
    );
    return meta;
  },

  async removeImportedFont(fileName: string): Promise<void> {
    if (isTauriRuntime()) {
      await invoke('delete_custom_font', { fileName });
      return;
    }
    if (typeof window !== 'undefined' && 'indexedDB' in window) {
      await idbDeleteFont(fileName);
    }
  },

  async queryInstalledSystemFonts(): Promise<string[]> {
    interface LocalFontData {
      family: string;
    }
    const win = window as unknown as {
      queryLocalFonts?: () => Promise<LocalFontData[]>;
    };
    if (typeof win.queryLocalFonts !== 'function') {
      return [];
    }
    try {
      const list = await win.queryLocalFonts();
      const unique = new Set<string>();
      for (const item of list) {
        if (item.family && item.family.trim().length > 0) {
          unique.add(item.family.trim());
        }
      }
      return Array.from(unique).sort((a, b) => a.localeCompare(b));
    } catch {
      return [];
    }
  },
};
