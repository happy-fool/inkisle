import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import type { EntityKind, WorkspaceMode } from '@/types/schema';

export type DrawerTabId = 'foreshadow' | EntityKind;

export type InlineHighlightStyle = 'classic' | 'underline' | 'tint' | 'badge';

export type CodexViewMode = 'split' | 'organizer' | 'tierlist';

export type AiModalTabId = 'naming' | 'outline' | 'continue' | 'map' | 'settings';

export type MiniSizePresetId = 'compact' | 'standard' | 'wide';

export const MINI_SIZE_PRESETS: ReadonlyArray<{
  id: MiniSizePresetId;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
}> = [
  { id: 'compact', label: '小巧 · 420×560', shortLabel: '小', width: 420, height: 560 },
  { id: 'standard', label: '适中 · 480×620', shortLabel: '中', width: 480, height: 620 },
  { id: 'wide', label: '舒展 · 580×700', shortLabel: '宽', width: 580, height: 700 },
];

interface ToastState {
  id: number;
  message: string;
}

export interface EditorLocateRequest {
  kind: 'foreshadow' | 'entity';
  id: string;
  nonce: number;
}

export interface TrashFlyItem {
  id: number;
  startX: number;
  startY: number;
  label: string;
}

const INLINE_HIGHLIGHT_KEY = 'inkisle_inline_highlights_v1';
const INLINE_HIGHLIGHT_STYLE_KEY = 'inkisle_highlight_style_v1';
const MINI_AOT_KEY = 'inkisle_mini_aot_v1';
const MINI_SIZE_KEY = 'inkisle_mini_size_v1';

function readInitialMiniAlwaysOnTop(): boolean {
  if (typeof window === 'undefined') return true;
  const raw = window.localStorage.getItem(MINI_AOT_KEY);
  return raw === null ? true : raw === '1';
}

function readInitialMiniSizePreset(): MiniSizePresetId {
  if (typeof window === 'undefined') return 'standard';
  const raw = window.localStorage.getItem(MINI_SIZE_KEY);
  if (raw === 'compact' || raw === 'standard' || raw === 'wide') {
    return raw;
  }
  return 'standard';
}

function readInitialInlineHighlight(): boolean {
  if (typeof window === 'undefined') return true;
  const raw = window.localStorage.getItem(INLINE_HIGHLIGHT_KEY);
  return raw === null ? true : raw === '1';
}

function readInitialHighlightStyle(): InlineHighlightStyle {
  if (typeof window === 'undefined') return 'classic';
  const raw = window.localStorage.getItem(INLINE_HIGHLIGHT_STYLE_KEY);
  if (
    raw === 'classic' ||
    raw === 'underline' ||
    raw === 'tint' ||
    raw === 'badge'
  ) {
    return raw;
  }
  return 'classic';
}

interface UiState {
  activeMode: WorkspaceMode;
  leftSidebarOpen: boolean;
  rightDrawerOpen: boolean;
  drawerTab: DrawerTabId;
  highlightedDrawerItemId: string | null;
  pendingEditorLocate: EditorLocateRequest | null;
  microOutlineOpen: boolean;
  focusMode: boolean;
  focusNavPeeking: boolean;
  miniMode: boolean;
  miniAlwaysOnTop: boolean;
  miniSizePreset: MiniSizePresetId;
  miniSessionBaseWords: number;
  typewriterMode: boolean;
  showInlineHighlights: boolean;
  inlineHighlightStyle: InlineHighlightStyle;
  bookshelfModalOpen: boolean;
  themeModalOpen: boolean;
  exportModalOpen: boolean;
  exportModalTab: 'export' | 'import';
  syncModalOpen: boolean;
  searchModalOpen: boolean;
  trashModalOpen: boolean;
  aiModalOpen: boolean;
  aiModalTab: AiModalTabId;
  aboutModalOpen: boolean;
  codexViewMode: CodexViewMode;
  codexCategoryFilter: string;
  boardItemPickerNonce: number;
  trashFlyItems: TrashFlyItem[];
  trashPulseNonce: number;
  toast: ToastState | null;

  setActiveMode: (mode: WorkspaceMode) => void;
  toggleLeftSidebar: (force?: boolean) => void;
  toggleRightDrawer: (force?: boolean) => void;
  setDrawerTab: (tab: DrawerTabId) => void;
  openDrawerAndFocus: (tab: DrawerTabId, itemId: string) => void;
  clearHighlightedDrawerItem: () => void;
  requestEditorLocate: (kind: 'foreshadow' | 'entity', id: string) => void;
  clearEditorLocate: () => void;
  toggleMicroOutline: (force?: boolean) => void;
  toggleFocusMode: (force?: boolean) => void;
  setFocusNavPeeking: (peeking: boolean) => void;
  setMiniModeState: (
    active: boolean,
    options?: { baseWords?: number; restoreSidebars?: boolean },
  ) => void;
  setMiniAlwaysOnTop: (alwaysOnTop: boolean) => void;
  setMiniSizePreset: (preset: MiniSizePresetId) => void;
  resetMiniSessionWords: (baseWords: number) => void;
  toggleTypewriterMode: (force?: boolean) => void;
  toggleInlineHighlights: (force?: boolean) => void;
  setInlineHighlightStyle: (style: InlineHighlightStyle) => void;
  setBookshelfModalOpen: (open: boolean) => void;
  setThemeModalOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean, tab?: 'export' | 'import') => void;
  setSyncModalOpen: (open: boolean) => void;
  setSearchModalOpen: (open: boolean) => void;
  setTrashModalOpen: (open: boolean) => void;
  setAiModalOpen: (open: boolean, tab?: AiModalTabId) => void;
  setAboutModalOpen: (open: boolean) => void;
  setCodexViewMode: (mode: CodexViewMode) => void;
  setCodexCategoryFilter: (catId: string) => void;
  requestBoardItemPicker: () => void;
  clearBoardItemPicker: () => void;
  triggerTrashFly: (source: { x: number; y: number } | null, label: string) => void;
  showToast: (message: string) => void;
  clearToast: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let highlightTimer: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = create<UiState>()(
  immer((set) => ({
    activeMode: 'write',
    leftSidebarOpen:
      typeof window !== 'undefined' ? window.innerWidth >= 960 : true,
    rightDrawerOpen:
      typeof window !== 'undefined' ? window.innerWidth >= 1180 : false,
    drawerTab: 'foreshadow',
    highlightedDrawerItemId: null,
    pendingEditorLocate: null,
    microOutlineOpen: typeof window === 'undefined' || window.innerWidth >= 768,
    focusMode: false,
    focusNavPeeking: false,
    miniMode: false,
    miniAlwaysOnTop: readInitialMiniAlwaysOnTop(),
    miniSizePreset: readInitialMiniSizePreset(),
    miniSessionBaseWords: 0,
    typewriterMode: false,
    showInlineHighlights: readInitialInlineHighlight(),
    inlineHighlightStyle: readInitialHighlightStyle(),
    bookshelfModalOpen: false,
    themeModalOpen: false,
    exportModalOpen: false,
    exportModalTab: 'export',
    syncModalOpen: false,
    searchModalOpen: false,
    trashModalOpen: false,
    aiModalOpen: false,
    aiModalTab: 'naming',
    aboutModalOpen: false,
    codexViewMode: 'split',
    codexCategoryFilter: 'all',
    boardItemPickerNonce: 0,
    trashFlyItems: [],
    trashPulseNonce: 0,
    toast: null,

    setActiveMode: (mode) => {
      set((state) => {
        state.activeMode = mode;
      });
    },

    toggleLeftSidebar: (force) => {
      set((state) => {
        state.leftSidebarOpen =
          force !== undefined ? force : !state.leftSidebarOpen;
      });
    },

    toggleRightDrawer: (force) => {
      set((state) => {
        state.rightDrawerOpen =
          force !== undefined ? force : !state.rightDrawerOpen;
      });
    },

    setDrawerTab: (tab) => {
      set((state) => {
        state.drawerTab = tab;
      });
    },

    openDrawerAndFocus: (tab, itemId) => {
      if (highlightTimer) {
        clearTimeout(highlightTimer);
      }
      set((state) => {
        state.rightDrawerOpen = true;
        state.drawerTab = tab;
        state.highlightedDrawerItemId = itemId;
      });
      highlightTimer = setTimeout(() => {
        set((state) => {
          if (state.highlightedDrawerItemId === itemId) {
            state.highlightedDrawerItemId = null;
          }
        });
      }, 2200);
    },

    clearHighlightedDrawerItem: () => {
      set((state) => {
        state.highlightedDrawerItemId = null;
      });
    },

    requestEditorLocate: (kind, id) => {
      set((state) => {
        state.activeMode = 'write';
        state.pendingEditorLocate = { kind, id, nonce: Date.now() };
      });
    },

    clearEditorLocate: () => {
      set((state) => {
        state.pendingEditorLocate = null;
      });
    },

    toggleMicroOutline: (force) => {
      set((state) => {
        state.microOutlineOpen =
          force !== undefined ? force : !state.microOutlineOpen;
      });
    },

    toggleFocusMode: (force) => {
      set((state) => {
        const next = force !== undefined ? force : !state.focusMode;
        state.focusMode = next;
        if (next) {
          state.leftSidebarOpen = false;
          state.rightDrawerOpen = false;
          state.focusNavPeeking = false;
        } else {
          // 小屏上两侧栏都是浮层，不能在退出专注时同时盖住正文。
          state.leftSidebarOpen = typeof window === 'undefined' || window.innerWidth >= 960;
          state.rightDrawerOpen = typeof window !== 'undefined' && window.innerWidth >= 1180;
          state.focusNavPeeking = false;
        }
      });
    },

    setFocusNavPeeking: (peeking) => {
      set((state) => {
        state.focusNavPeeking = peeking;
      });
    },

    setMiniModeState: (active, options) => {
      set((state) => {
        state.miniMode = active;
        if (active) {
          state.activeMode = 'write';
          state.focusMode = false;
          state.focusNavPeeking = false;
          state.leftSidebarOpen = false;
          state.rightDrawerOpen = false;
          if (typeof options?.baseWords === 'number') {
            state.miniSessionBaseWords = options.baseWords;
          }
        } else {
          state.focusMode = false;
          state.focusNavPeeking = false;
          if (options?.restoreSidebars) {
            state.leftSidebarOpen = true;
            state.rightDrawerOpen = true;
          } else {
            state.leftSidebarOpen =
              typeof window === 'undefined' || window.innerWidth >= 960;
            state.rightDrawerOpen =
              typeof window !== 'undefined' && window.innerWidth >= 1180;
          }
        }
      });
    },

    setMiniAlwaysOnTop: (alwaysOnTop) => {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(MINI_AOT_KEY, alwaysOnTop ? '1' : '0');
      }
      set((state) => {
        state.miniAlwaysOnTop = alwaysOnTop;
      });
    },

    setMiniSizePreset: (preset) => {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(MINI_SIZE_KEY, preset);
      }
      set((state) => {
        state.miniSizePreset = preset;
      });
    },

    resetMiniSessionWords: (baseWords) => {
      set((state) => {
        state.miniSessionBaseWords = baseWords;
      });
    },

    toggleTypewriterMode: (force) => {
      set((state) => {
        state.typewriterMode =
          force !== undefined ? force : !state.typewriterMode;
      });
    },

    toggleInlineHighlights: (force) => {
      set((state) => {
        const next = force !== undefined ? force : !state.showInlineHighlights;
        state.showInlineHighlights = next;
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(INLINE_HIGHLIGHT_KEY, next ? '1' : '0');
        }
      });
    },

    setInlineHighlightStyle: (style) => {
      set((state) => {
        state.inlineHighlightStyle = style;
        state.showInlineHighlights = true;
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(INLINE_HIGHLIGHT_STYLE_KEY, style);
          window.localStorage.setItem(INLINE_HIGHLIGHT_KEY, '1');
        }
      });
    },

    setBookshelfModalOpen: (open) => {
      set((state) => {
        state.bookshelfModalOpen = open;
      });
    },

    setThemeModalOpen: (open) => {
      set((state) => {
        state.themeModalOpen = open;
      });
    },

    setExportModalOpen: (open, tab) => {
      set((state) => {
        state.exportModalOpen = open;
        if (tab) {
          state.exportModalTab = tab;
        }
      });
    },

    setSyncModalOpen: (open) => {
      set((state) => {
        state.syncModalOpen = open;
      });
    },

    setSearchModalOpen: (open) => {
      set((state) => {
        state.searchModalOpen = open;
      });
    },

    setTrashModalOpen: (open) => {
      set((state) => {
        state.trashModalOpen = open;
      });
    },

    setAiModalOpen: (open, tab) => {
      set((state) => {
        state.aiModalOpen = open;
        if (tab) {
          state.aiModalTab = tab;
        }
      });
    },

    setAboutModalOpen: (open) => {
      set((state) => {
        state.aboutModalOpen = open;
      });
    },

    setCodexViewMode: (mode) => {
      set((state) => {
        state.codexViewMode = mode;
      });
    },

    setCodexCategoryFilter: (catId) => {
      set((state) => {
        state.codexCategoryFilter = catId;
      });
    },

    requestBoardItemPicker: () => {
      set((state) => {
        state.boardItemPickerNonce = Date.now();
      });
    },

    clearBoardItemPicker: () => {
      set((state) => {
        state.boardItemPickerNonce = 0;
      });
    },

    triggerTrashFly: (source, label) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      const startX =
        source?.x ?? (typeof window !== 'undefined' ? window.innerWidth * 0.45 : 400);
      const startY =
        source?.y ?? (typeof window !== 'undefined' ? window.innerHeight * 0.45 : 300);
      set((state) => {
        state.trashFlyItems.push({ id, startX, startY, label });
      });
      setTimeout(() => {
        set((state) => {
          state.trashPulseNonce = Date.now();
        });
      }, 420);
      setTimeout(() => {
        set((state) => {
          state.trashFlyItems = state.trashFlyItems.filter((i) => i.id !== id);
        });
      }, 720);
    },

    showToast: (message) => {
      if (toastTimer) {
        clearTimeout(toastTimer);
      }
      const id = Date.now();
      set((state) => {
        state.toast = { id, message };
      });
      toastTimer = setTimeout(() => {
        set((state) => {
          if (state.toast?.id === id) {
            state.toast = null;
          }
        });
      }, 2400);
    },

    clearToast: () => {
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
      set((state) => {
        state.toast = null;
      });
    },
  })),
);
