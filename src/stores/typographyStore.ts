import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { createId } from '@/lib/device';
import {
  BUILTIN_FONT_PRESETS,
  fontManager,
  makeImportedCssFamily,
  quoteFontFamily,
  type FontPreset,
  type StoredFontMeta,
} from '@/lib/fontManager';
import type { ThemeId } from '@/types/schema';

export type FontSourceMode = 'preset' | 'imported' | 'system';
export type PageWidthMode = 'fixed' | 'auto';
export type FontScopeMode = 'editor' | 'literary' | 'global';

export interface InterfacePreset {
  id: string;
  name: string;
  theme: ThemeId;
  fontSize: number;
  lineHeight: number;
  pageWidthMode: PageWidthMode;
  pageWidth: number;
  fontMode: FontSourceMode;
  presetId: FontPreset['id'];
  importedFontFileName: string | null;
  systemFontName: string;
  fontScope?: FontScopeMode;
  leftSidebarOpen: boolean;
  rightDrawerOpen: boolean;
  microOutlineOpen: boolean;
  typewriterMode: boolean;
  showInlineHighlights: boolean;
  builtIn?: boolean;
}

interface PersistedTypography {
  fontSize: number;
  lineHeight: number;
  pageWidth: number;
  pageWidthMode: PageWidthMode;
  fontMode: FontSourceMode;
  presetId: FontPreset['id'];
  importedFontFileName: string | null;
  systemFontName: string;
  fontScope: FontScopeMode;
}

const STORAGE_KEY = 'inkisle_typography_v1';
const INTERFACE_PRESETS_KEY = 'inkisle_interface_presets_v1';

const DEFAULT_TYPOGRAPHY: PersistedTypography = {
  fontSize: 17.5,
  lineHeight: 2.08,
  pageWidth: 710,
  pageWidthMode: 'fixed',
  fontMode: 'preset',
  presetId: 'serif',
  importedFontFileName: null,
  systemFontName: '',
  fontScope: 'literary',
};

const BUILTIN_INTERFACE_PRESETS: InterfacePreset[] = [
  {
    id: 'preset_classic_paper',
    name: '宣纸经典精读',
    theme: 'paper',
    fontSize: 17.5,
    lineHeight: 2.08,
    pageWidthMode: 'fixed',
    pageWidth: 710,
    fontMode: 'preset',
    presetId: 'serif',
    importedFontFileName: null,
    systemFontName: '',
    leftSidebarOpen: true,
    rightDrawerOpen: true,
    microOutlineOpen: true,
    typewriterMode: false,
    showInlineHighlights: true,
    builtIn: true,
  },
  {
    id: 'preset_wide_auto',
    name: '满幅舒展创作',
    theme: 'celadon',
    fontSize: 18,
    lineHeight: 2.15,
    pageWidthMode: 'auto',
    pageWidth: 860,
    fontMode: 'preset',
    presetId: 'serif',
    importedFontFileName: null,
    systemFontName: '',
    leftSidebarOpen: true,
    rightDrawerOpen: false,
    microOutlineOpen: false,
    typewriterMode: true,
    showInlineHighlights: true,
    builtIn: true,
  },
  {
    id: 'preset_night_proof',
    name: '暗墨无扰校稿',
    theme: 'ink',
    fontSize: 18.5,
    lineHeight: 2.1,
    pageWidthMode: 'fixed',
    pageWidth: 780,
    fontMode: 'preset',
    presetId: 'sans',
    importedFontFileName: null,
    systemFontName: '',
    leftSidebarOpen: false,
    rightDrawerOpen: false,
    microOutlineOpen: false,
    typewriterMode: false,
    showInlineHighlights: false,
    builtIn: true,
  },
];

function loadInterfacePresets(): InterfacePreset[] {
  if (typeof window === 'undefined') return BUILTIN_INTERFACE_PRESETS;
  try {
    const raw = window.localStorage.getItem(INTERFACE_PRESETS_KEY);
    if (!raw) return BUILTIN_INTERFACE_PRESETS;
    const parsed = JSON.parse(raw) as InterfacePreset[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return BUILTIN_INTERFACE_PRESETS;
    }
    return parsed;
  } catch {
    return BUILTIN_INTERFACE_PRESETS;
  }
}

function saveInterfacePresets(presets: InterfacePreset[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(INTERFACE_PRESETS_KEY, JSON.stringify(presets));
}

function loadPersistedTypography(): PersistedTypography {
  if (typeof window === 'undefined') return DEFAULT_TYPOGRAPHY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TYPOGRAPHY;
    const parsed = JSON.parse(raw) as Partial<PersistedTypography>;
    const fontSize =
      typeof parsed.fontSize === 'number' &&
      parsed.fontSize >= 14 &&
      parsed.fontSize <= 26
        ? parsed.fontSize
        : DEFAULT_TYPOGRAPHY.fontSize;
    const lineHeight =
      typeof parsed.lineHeight === 'number' &&
      parsed.lineHeight >= 1.6 &&
      parsed.lineHeight <= 2.6
        ? parsed.lineHeight
        : DEFAULT_TYPOGRAPHY.lineHeight;
    const pageWidth =
      typeof parsed.pageWidth === 'number' &&
      parsed.pageWidth >= 560 &&
      parsed.pageWidth <= 1040
        ? Math.round(parsed.pageWidth / 10) * 10
        : DEFAULT_TYPOGRAPHY.pageWidth;
    const pageWidthMode: PageWidthMode =
      parsed.pageWidthMode === 'auto' ? 'auto' : 'fixed';
    const fontMode: FontSourceMode =
      parsed.fontMode === 'imported' || parsed.fontMode === 'system'
        ? parsed.fontMode
        : 'preset';
    const presetId: FontPreset['id'] =
      parsed.presetId === 'sans' ||
      parsed.presetId === 'kai' ||
      parsed.presetId === 'fangsong'
        ? parsed.presetId
        : 'serif';

    const fontScope: FontScopeMode =
      parsed.fontScope === 'editor' || parsed.fontScope === 'global'
        ? parsed.fontScope
        : 'literary';

    return {
      fontSize,
      lineHeight,
      pageWidth,
      pageWidthMode,
      fontMode,
      presetId,
      importedFontFileName:
        typeof parsed.importedFontFileName === 'string'
          ? parsed.importedFontFileName
          : null,
      systemFontName:
        typeof parsed.systemFontName === 'string' ? parsed.systemFontName : '',
      fontScope,
    };
  } catch {
    return DEFAULT_TYPOGRAPHY;
  }
}

function savePersistedTypography(value: PersistedTypography): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
}

interface TypographyState extends PersistedTypography {
  importedFonts: StoredFontMeta[];
  fontsHydrated: boolean;
  interfacePresets: InterfacePreset[];

  hydrateFonts: () => Promise<void>;
  setFontSize: (size: number) => void;
  setLineHeight: (lineHeight: number) => void;
  setPageWidth: (width: number) => void;
  setPageWidthMode: (mode: PageWidthMode) => void;
  setFontScope: (scope: FontScopeMode) => void;
  selectPreset: (presetId: FontPreset['id']) => void;
  selectImportedFont: (fileName: string) => void;
  selectSystemFont: (fontName: string) => void;
  importExternalFont: (file: File) => Promise<StoredFontMeta>;
  deleteImportedFont: (fileName: string) => Promise<void>;
  saveInterfacePreset: (
    name: string,
    extra: {
      theme: ThemeId;
      leftSidebarOpen: boolean;
      rightDrawerOpen: boolean;
      microOutlineOpen: boolean;
      typewriterMode: boolean;
      showInlineHighlights: boolean;
    },
  ) => InterfacePreset;
  deleteInterfacePreset: (presetId: string) => void;
  applyTypographyFromPreset: (preset: InterfacePreset) => void;
  resetTypography: () => void;
  resolveEditorFontStack: () => string;
}

const initial = loadPersistedTypography();

function snapshotPersisted(state: TypographyState): PersistedTypography {
  return {
    fontSize: state.fontSize,
    lineHeight: state.lineHeight,
    pageWidth: state.pageWidth,
    pageWidthMode: state.pageWidthMode,
    fontMode: state.fontMode,
    presetId: state.presetId,
    importedFontFileName: state.importedFontFileName,
    systemFontName: state.systemFontName,
    fontScope: state.fontScope,
  };
}

export const useTypographyStore = create<TypographyState>()(
  immer((set, get) => ({
    ...initial,
    importedFonts: [],
    fontsHydrated: false,
    interfacePresets: loadInterfacePresets(),

    hydrateFonts: async () => {
      if (get().fontsHydrated) return;
      try {
        const list = await fontManager.loadAllImportedFonts();
        set((state) => {
          state.importedFonts = list;
          state.fontsHydrated = true;
          if (
            state.fontMode === 'imported' &&
            state.importedFontFileName &&
            !list.some((item) => item.fileName === state.importedFontFileName)
          ) {
            state.fontMode = 'preset';
            state.importedFontFileName = null;
          }
        });
        savePersistedTypography(snapshotPersisted(get()));
      } catch {
        set((state) => {
          state.fontsHydrated = true;
        });
      }
    },

    setFontSize: (size) => {
      const clamped = Math.round(Math.min(26, Math.max(14, size)) * 2) / 2;
      set((state) => {
        state.fontSize = clamped;
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    setLineHeight: (lineHeight) => {
      const clamped =
        Math.round(Math.min(2.5, Math.max(1.65, lineHeight)) * 20) / 20;
      set((state) => {
        state.lineHeight = clamped;
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    setPageWidth: (width) => {
      const clamped = Math.round(Math.min(1040, Math.max(560, width)) / 10) * 10;
      set((state) => {
        state.pageWidthMode = 'fixed';
        state.pageWidth = clamped;
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    setPageWidthMode: (mode) => {
      set((state) => {
        state.pageWidthMode = mode;
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    setFontScope: (scope) => {
      set((state) => {
        state.fontScope = scope;
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    selectPreset: (presetId) => {
      set((state) => {
        state.fontMode = 'preset';
        state.presetId = presetId;
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    selectImportedFont: (fileName) => {
      set((state) => {
        state.fontMode = 'imported';
        state.importedFontFileName = fileName;
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    selectSystemFont: (fontName) => {
      const trimmed = fontName.trim();
      if (!trimmed) return;
      set((state) => {
        state.fontMode = 'system';
        state.systemFontName = trimmed;
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    importExternalFont: async (file) => {
      const meta = await fontManager.importFontFile(file);
      set((state) => {
        const idx = state.importedFonts.findIndex(
          (item) => item.fileName === meta.fileName,
        );
        if (idx >= 0) {
          state.importedFonts[idx] = meta;
        } else {
          state.importedFonts.push(meta);
          state.importedFonts.sort((a, b) =>
            a.familyName.localeCompare(b.familyName),
          );
        }
        state.fontMode = 'imported';
        state.importedFontFileName = meta.fileName;
      });
      savePersistedTypography(snapshotPersisted(get()));
      return meta;
    },

    deleteImportedFont: async (fileName) => {
      await fontManager.removeImportedFont(fileName);
      set((state) => {
        state.importedFonts = state.importedFonts.filter(
          (item) => item.fileName !== fileName,
        );
        if (
          state.fontMode === 'imported' &&
          state.importedFontFileName === fileName
        ) {
          state.fontMode = 'preset';
          state.importedFontFileName = null;
        }
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    saveInterfacePreset: (name, extra) => {
      const s = get();
      const created: InterfacePreset = {
        id: createId('uip'),
        name: name.trim() || `自定义预设 ${s.interfacePresets.length + 1}`,
        theme: extra.theme,
        fontSize: s.fontSize,
        lineHeight: s.lineHeight,
        pageWidthMode: s.pageWidthMode,
        pageWidth: s.pageWidth,
        fontMode: s.fontMode,
        presetId: s.presetId,
        importedFontFileName: s.importedFontFileName,
        systemFontName: s.systemFontName,
        fontScope: s.fontScope,
        leftSidebarOpen: extra.leftSidebarOpen,
        rightDrawerOpen: extra.rightDrawerOpen,
        microOutlineOpen: extra.microOutlineOpen,
        typewriterMode: extra.typewriterMode,
        showInlineHighlights: extra.showInlineHighlights,
        builtIn: false,
      };
      set((state) => {
        state.interfacePresets.push(created);
      });
      saveInterfacePresets(get().interfacePresets);
      return created;
    },

    deleteInterfacePreset: (presetId) => {
      set((state) => {
        if (state.interfacePresets.length <= 1) return;
        state.interfacePresets = state.interfacePresets.filter(
          (p) => p.id !== presetId,
        );
      });
      saveInterfacePresets(get().interfacePresets);
    },

    applyTypographyFromPreset: (preset) => {
      set((state) => {
        state.fontSize = preset.fontSize;
        state.lineHeight = preset.lineHeight;
        state.pageWidthMode = preset.pageWidthMode;
        state.pageWidth = preset.pageWidth;
        state.fontMode = preset.fontMode;
        state.presetId = preset.presetId;
        state.importedFontFileName = preset.importedFontFileName;
        state.systemFontName = preset.systemFontName;
        if (preset.fontScope) {
          state.fontScope = preset.fontScope;
        }
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    resetTypography: () => {
      set((state) => {
        state.fontSize = DEFAULT_TYPOGRAPHY.fontSize;
        state.lineHeight = DEFAULT_TYPOGRAPHY.lineHeight;
        state.pageWidth = DEFAULT_TYPOGRAPHY.pageWidth;
        state.pageWidthMode = DEFAULT_TYPOGRAPHY.pageWidthMode;
        state.fontMode = DEFAULT_TYPOGRAPHY.fontMode;
        state.presetId = DEFAULT_TYPOGRAPHY.presetId;
        state.importedFontFileName = null;
        state.systemFontName = '';
        state.fontScope = DEFAULT_TYPOGRAPHY.fontScope;
      });
      savePersistedTypography(snapshotPersisted(get()));
    },

    resolveEditorFontStack: () => {
      const state = get();
      const fallbackPreset =
        BUILTIN_FONT_PRESETS.find((p) => p.id === state.presetId) ??
        BUILTIN_FONT_PRESETS[0];
      const fallbackStack =
        fallbackPreset?.stack ?? '"Noto Serif SC", Georgia, serif';

      if (state.fontMode === 'imported' && state.importedFontFileName) {
        const cssFamily = makeImportedCssFamily(state.importedFontFileName);
        return `${quoteFontFamily(cssFamily)}, ${fallbackStack}`;
      }
      if (state.fontMode === 'system' && state.systemFontName.trim().length > 0) {
        return `${quoteFontFamily(state.systemFontName.trim())}, ${fallbackStack}`;
      }
      return fallbackStack;
    },
  })),
);
