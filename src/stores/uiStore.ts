import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import type { EntityKind, WorkspaceMode } from '@/types/schema';

export type DrawerTabId = 'foreshadow' | EntityKind;

export type InlineHighlightStyle = 'classic' | 'underline' | 'tint' | 'badge';

export type CodexViewMode = 'split' | 'organizer' | 'tierlist' | 'graph';

export type SettingsTabId =
  | 'toolbar'
  | 'appearance'
  | 'writing'
  | 'storage'
  | 'integrations'
  | 'about';

export type ToolbarItemKey =
  | 'savePolicy'
  | 'wordProgress'
  | 'search'
  | 'ai'
  | 'ambient'
  | 'typography'
  | 'theme'
  | 'sync'
  | 'export'
  | 'trash'
  | 'about'
  | 'miniMode'
  | 'focusMode'
  | 'rightDrawer';

export interface ToolbarItemMeta {
  key: ToolbarItemKey;
  label: string;
  desc: string;
  group: 'writing' | 'appearance' | 'data' | 'window';
}

export const TOOLBAR_ITEM_META: ReadonlyArray<ToolbarItemMeta> = [
  { key: 'savePolicy', label: '本地保存状态', desc: '显示落盘状态胶囊与护盘策略快捷入口', group: 'writing' },
  { key: 'wordProgress', label: '字数进度环', desc: '展示本章字数与每日目标进度环（宽屏）', group: 'writing' },
  { key: 'search', label: '全文检索替换', desc: '快速打开全文查找与批量替换（Ctrl+F）', group: 'writing' },
  { key: 'ai', label: 'AI 灵感工坊', desc: '起名、大纲灵感、续写与地图底图生成', group: 'writing' },
  { key: 'ambient', label: '专注氛围白噪音', desc: '雨声、木柴与纸笔白噪音混音器', group: 'appearance' },
  { key: 'typography', label: '排版与字体', desc: '字号、行距、页宽、外部字体与界面预设', group: 'appearance' },
  { key: 'theme', label: '文艺主题画廊', desc: '8 款纸感/暗墨/Gruvbox 主题快速切换', group: 'appearance' },
  { key: 'sync', label: '局域网同步', desc: '电脑与安卓平板/手机局域网扫码同步', group: 'data' },
  { key: 'export', label: '导入与导出', desc: '多格式书稿导出与备份文件导入', group: 'data' },
  { key: 'trash', label: '回收站', desc: '查看并无损还原已删除章节/设定/阶段', group: 'data' },
  { key: 'about', label: '关于与更新', desc: '版本信息、更新日志、在线自动更新与仓库', group: 'window' },
  { key: 'miniMode', label: '极简小窗写作', desc: '置顶悬浮小窗专注码字（Ctrl+Shift+M）', group: 'window' },
  { key: 'focusMode', label: '专注全屏模式', desc: '隐藏顶栏与双侧边栏沉浸写作（Ctrl+Shift+F）', group: 'window' },
  { key: 'rightDrawer', label: '本章关联抽屉', desc: '切换右侧伏笔、角色、地点与设定提醒栏', group: 'window' },
];

export const DEFAULT_TOOLBAR_VISIBILITY: Record<ToolbarItemKey, boolean> = {
  savePolicy: true,
  wordProgress: true,
  search: true,
  ai: true,
  ambient: true,
  typography: true,
  theme: true,
  sync: true,
  export: true,
  trash: true,
  about: false,
  miniMode: true,
  focusMode: true,
  rightDrawer: true,
};

export const MINIMAL_TOOLBAR_VISIBILITY: Record<ToolbarItemKey, boolean> = {
  savePolicy: true,
  wordProgress: false,
  search: true,
  ai: false,
  ambient: false,
  typography: false,
  theme: false,
  sync: true,
  export: false,
  trash: false,
  about: false,
  miniMode: false,
  focusMode: true,
  rightDrawer: true,
};

export interface BoardFocusRequest {
  boardId: string;
  entityId?: string;
  nonce: number;
}

export interface CodexJumpRequest {
  kind: 'entity' | 'foreshadow' | 'stage';
  id: string;
  nonce: number;
}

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
const TOOLBAR_VISIBILITY_KEY = 'inkisle_toolbar_visibility_v1';
const DRAWER_CARD_CONTENT_KEY = 'inkisle_drawer_card_content_v1';

function readInitialDrawerCardContent(): boolean {
  if (typeof window === 'undefined') return true;
  const raw = window.localStorage.getItem(DRAWER_CARD_CONTENT_KEY);
  return raw === null ? true : raw === '1';
}

function readInitialToolbarVisibility(): Record<ToolbarItemKey, boolean> {
  if (typeof window === 'undefined') return { ...DEFAULT_TOOLBAR_VISIBILITY };
  try {
    const raw = window.localStorage.getItem(TOOLBAR_VISIBILITY_KEY);
    if (!raw) return { ...DEFAULT_TOOLBAR_VISIBILITY };
    const parsed = JSON.parse(raw) as Partial<Record<ToolbarItemKey, unknown>>;
    const out = { ...DEFAULT_TOOLBAR_VISIBILITY };
    for (const item of TOOLBAR_ITEM_META) {
      if (typeof parsed[item.key] === 'boolean') {
        out[item.key] = parsed[item.key] as boolean;
      }
    }
    return out;
  } catch {
    return { ...DEFAULT_TOOLBAR_VISIBILITY };
  }
}

function saveToolbarVisibility(map: Record<ToolbarItemKey, boolean>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOOLBAR_VISIBILITY_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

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
  showDrawerCardContent: boolean;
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
  settingsModalOpen: boolean;
  settingsModalTab: SettingsTabId;
  toolbarVisibility: Record<ToolbarItemKey, boolean>;
  pendingBoardFocus: BoardFocusRequest | null;
  pendingCodexTarget: CodexJumpRequest | null;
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
  toggleDrawerCardContent: (force?: boolean) => void;
  setBookshelfModalOpen: (open: boolean) => void;
  setThemeModalOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean, tab?: 'export' | 'import') => void;
  setSyncModalOpen: (open: boolean) => void;
  setSearchModalOpen: (open: boolean) => void;
  setTrashModalOpen: (open: boolean) => void;
  setAiModalOpen: (open: boolean, tab?: AiModalTabId) => void;
  setAboutModalOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean, tab?: SettingsTabId) => void;
  setToolbarItemVisible: (key: ToolbarItemKey, visible: boolean) => void;
  applyToolbarPreset: (preset: 'default' | 'all' | 'minimal') => void;
  jumpToWhiteboard: (boardId: string, entityId?: string) => void;
  clearPendingBoardFocus: () => void;
  jumpToCodexItem: (kind: 'entity' | 'foreshadow' | 'stage', id: string) => void;
  clearPendingCodexTarget: () => void;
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
    showDrawerCardContent: readInitialDrawerCardContent(),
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
    settingsModalOpen: false,
    settingsModalTab: 'toolbar',
    toolbarVisibility: readInitialToolbarVisibility(),
    pendingBoardFocus: null,
    pendingCodexTarget: null,
    codexViewMode: 'split',
    codexCategoryFilter: 'all',
    boardItemPickerNonce: 0,
    trashFlyItems: [],
    trashPulseNonce: 0,
    toast: null,

    setActiveMode: (mode) => {
      set((state) => {
        state.activeMode = mode;
        // 打开设定集时默认收起右侧关联抽屉，释放完整精编空间
        if (mode === 'codex') {
          state.rightDrawerOpen = false;
        }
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

    toggleDrawerCardContent: (force) => {
      set((state) => {
        const next = force !== undefined ? force : !state.showDrawerCardContent;
        state.showDrawerCardContent = next;
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(
            DRAWER_CARD_CONTENT_KEY,
            next ? '1' : '0',
          );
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

    setSettingsModalOpen: (open, tab) => {
      set((state) => {
        state.settingsModalOpen = open;
        if (tab) {
          state.settingsModalTab = tab;
        }
      });
    },

    setToolbarItemVisible: (key, visible) => {
      set((state) => {
        state.toolbarVisibility[key] = visible;
        saveToolbarVisibility({ ...state.toolbarVisibility });
      });
    },

    applyToolbarPreset: (preset) => {
      set((state) => {
        const next: Record<ToolbarItemKey, boolean> =
          preset === 'all'
            ? (Object.fromEntries(
                TOOLBAR_ITEM_META.map((item) => [item.key, true]),
              ) as Record<ToolbarItemKey, boolean>)
            : preset === 'minimal'
              ? { ...MINIMAL_TOOLBAR_VISIBILITY }
              : { ...DEFAULT_TOOLBAR_VISIBILITY };
        state.toolbarVisibility = next;
        saveToolbarVisibility(next);
      });
    },

    jumpToWhiteboard: (boardId, entityId) => {
      set((state) => {
        state.activeMode = 'board';
        state.pendingBoardFocus = {
          boardId,
          entityId,
          nonce: Date.now(),
        };
      });
    },

    clearPendingBoardFocus: () => {
      set((state) => {
        state.pendingBoardFocus = null;
      });
    },

    jumpToCodexItem: (kind, id) => {
      set((state) => {
        state.activeMode = 'codex';
        state.codexViewMode = 'split';
        state.pendingCodexTarget = {
          kind,
          id,
          nonce: Date.now(),
        };
      });
    },

    clearPendingCodexTarget: () => {
      set((state) => {
        state.pendingCodexTarget = null;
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
