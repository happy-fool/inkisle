import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookPlus,
  Check,
  Compass,
  Copy,
  Feather,
  ListTree,
  Loader2,
  Map as MapIcon,
  Plus,
  Settings2,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { AiSettingsPanel } from '@/features/ai/AiSettingsPanel';
import { BUILTIN_MAP_ASSETS } from '@/features/worldmap/mapAssets';
import {
  generateAiContinuation,
  generateAiMapBlueprint,
  generateAiNames,
  generateAiOutlineBeats,
  generateOfflineDemoContinuation,
  generateOfflineDemoMapBlueprint,
  generateOfflineDemoNames,
  generateOfflineDemoOutlineBeats,
  type AiContinueDirection,
  type AiContinueLength,
  type AiMapBlueprint,
  type AiNameCandidate,
  type AiNamingStyle,
  type AiNamingTargetKind,
  type AiOutlineBeat,
} from '@/lib/aiClient';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { extractPlainTextFromTipTap } from '@/lib/wordCount';
import { useAiStore } from '@/stores/aiStore';
import { useBookStore } from '@/stores/bookStore';
import {
  useMapDrawingStore,
  type MapBrushKind,
  type MapStroke,
} from '@/stores/mapDrawingStore';
import { useMultiMapStore } from '@/stores/multiMapStore';
import { useUiStore, type AiModalTabId } from '@/stores/uiStore';
import type { EntityKind } from '@/types/schema';

interface AiStudioModalProps {
  open: boolean;
  onClose: () => void;
}

const NAMING_TARGETS: ReadonlyArray<{
  id: AiNamingTargetKind;
  label: string;
  accent: string;
}> = [
  { id: 'character', label: '角色人名', accent: 'var(--color-char)' },
  { id: 'location', label: '地点地名', accent: 'var(--color-loc)' },
  { id: 'lore', label: '势力器物设定', accent: 'var(--color-lore)' },
  { id: 'title', label: '书名与章名', accent: 'var(--color-fs)' },
];

const NAMING_STYLES: ReadonlyArray<AiNamingStyle> = [
  '古典仙侠',
  '西方奇幻',
  '现代都市',
  '赛博科幻',
  '悬疑克苏鲁',
  '莫兰迪文艺',
];

const CONTINUE_DIRECTIONS: ReadonlyArray<AiContinueDirection> = [
  '自然顺承推进',
  '心理与环境细描',
  '对话冲突拉满',
  '埋下悬念钩子',
  '节奏加快转折',
];

const CONTINUE_LENGTHS: ReadonlyArray<{
  id: AiContinueLength;
  label: string;
}> = [
  { id: 'short', label: '简短 · 约 300 字' },
  { id: 'medium', label: '标准 · 约 600 字' },
  { id: 'long', label: '展开 · 约 1000 字' },
];

const MAP_PROMPT_PRESETS: ReadonlyArray<{ label: string; prompt: string }> = [
  {
    label: '群山古都与大河',
    prompt:
      '群山环抱的古都，一条大河从西北穿城流向东南大泽，东岸有松林与古遗迹，西侧有官道通往村庄。',
  },
  {
    label: '三岛群礁与航路',
    prompt:
      '海面上有三座大小不一的群岛，主岛建有灰盐港与灯塔，东北方是断碑孤屿，南方是火山礁岛，中间以航路相连。',
  },
  {
    label: '环形赛博城区',
    prompt:
      '同心圆布局的近未来环形城区，中央矗立白鲸高塔，十字主干道分割东西下城区，南部有冷却运河穿过。',
  },
];

function previewStrokeStyle(brush: MapBrushKind): {
  stroke: string;
  fill: string;
  fillOpacity: number;
  dash?: string;
} {
  switch (brush) {
    case 'land':
      return {
        stroke: 'var(--map-coast)',
        fill: 'var(--map-land)',
        fillOpacity: 0.72,
      };
    case 'river':
      return {
        stroke: 'var(--color-char)',
        fill: 'none',
        fillOpacity: 0,
      };
    case 'lake':
      return {
        stroke: 'var(--color-char)',
        fill: 'var(--color-char-bg)',
        fillOpacity: 0.75,
      };
    case 'road':
      return {
        stroke: 'var(--color-fs)',
        fill: 'none',
        fillOpacity: 0,
        dash: '7 5',
      };
    case 'border':
      return {
        stroke: 'var(--color-lore)',
        fill: 'none',
        fillOpacity: 0,
        dash: '10 6',
      };
    case 'wash':
      return {
        stroke: 'var(--color-loc)',
        fill: 'var(--color-loc-bg)',
        fillOpacity: 0.55,
      };
    default:
      return {
        stroke: 'var(--map-ink)',
        fill: 'none',
        fillOpacity: 0,
      };
  }
}

function renderPreviewStroke(
  stroke: Omit<MapStroke, 'id'>,
  idx: number,
): React.ReactNode {
  if (stroke.points.length < 2) return null;
  const style = previewStrokeStyle(stroke.brush);
  const shape = stroke.shape ?? 'freehand';
  const p0 = stroke.points[0]!;
  const p1 = stroke.points[stroke.points.length - 1]!;

  if (shape === 'rect') {
    const x = Math.min(p0.x, p1.x);
    const y = Math.min(p0.y, p1.y);
    const w = Math.max(4, Math.abs(p1.x - p0.x));
    const h = Math.max(4, Math.abs(p1.y - p0.y));
    return (
      <rect
        key={`pv-st-${idx}`}
        x={x}
        y={y}
        width={w}
        height={h}
        rx={6}
        fill={style.fill}
        fillOpacity={style.fillOpacity}
        stroke={style.stroke}
        strokeWidth={stroke.strokeWidth}
        strokeDasharray={style.dash}
      />
    );
  }

  if (shape === 'circle') {
    const cx = (p0.x + p1.x) / 2;
    const cy = (p0.y + p1.y) / 2;
    const rx = Math.max(4, Math.abs(p1.x - p0.x) / 2);
    const ry = Math.max(4, Math.abs(p1.y - p0.y) / 2);
    return (
      <ellipse
        key={`pv-st-${idx}`}
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill={style.fill}
        fillOpacity={style.fillOpacity}
        stroke={style.stroke}
        strokeWidth={stroke.strokeWidth}
        strokeDasharray={style.dash}
      />
    );
  }

  if (shape === 'line') {
    return (
      <line
        key={`pv-st-${idx}`}
        x1={p0.x}
        y1={p0.y}
        x2={p1.x}
        y2={p1.y}
        stroke={style.stroke}
        strokeWidth={stroke.strokeWidth}
        strokeLinecap="round"
        strokeDasharray={style.dash}
      />
    );
  }

  const d =
    stroke.points
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
      .join(' ') +
    (stroke.brush === 'land' ||
    stroke.brush === 'lake' ||
    stroke.brush === 'wash'
      ? ' Z'
      : '');
  return (
    <path
      key={`pv-st-${idx}`}
      d={d}
      fill={style.fill}
      fillOpacity={style.fillOpacity}
      stroke={style.stroke}
      strokeWidth={stroke.strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={style.dash}
    />
  );
}

export function AiStudioModal({ open, onClose }: AiStudioModalProps) {
  const activeTab = useUiStore((s) => s.aiModalTab);
  const setAiModalOpen = useUiStore((s) => s.setAiModalOpen);
  const setActiveMode = useUiStore((s) => s.setActiveMode);
  const showToast = useUiStore((s) => s.showToast);

  const book = useBookStore((s) => s.book);
  const chapters = useBookStore((s) => s.chapters);
  const activeChapterId = useBookStore((s) => s.activeChapterId);
  const entities = useBookStore((s) => s.entities);
  const createEntity = useBookStore((s) => s.createEntity);
  const createChapter = useBookStore((s) => s.createChapter);
  const updateChapterLocal = useBookStore((s) => s.updateChapterLocal);
  const persistChapter = useBookStore((s) => s.persistChapter);
  const appendTextToChapter = useBookStore((s) => s.appendTextToChapter);
  const applyBlueprint = useMapDrawingStore((s) => s.applyBlueprint);

  const config = useAiStore((s) => s.config);

  const activeChapter =
    chapters.find((c) => c.id === activeChapterId) ?? chapters[0] ?? null;

  // 1. 起名工坊状态
  const [namingTarget, setNamingTarget] =
    useState<AiNamingTargetKind>('character');
  const [namingStyle, setNamingStyle] = useState<AiNamingStyle>('莫兰迪文艺');
  const [namingPrompt, setNamingPrompt] = useState('');
  const [namingLoading, setNamingLoading] = useState(false);
  const [namingError, setNamingError] = useState<string | null>(null);
  const [nameResults, setNameResults] = useState<AiNameCandidate[]>([]);
  const [copiedName, setCopiedName] = useState<string | null>(null);
  const [addedNames, setAddedNames] = useState<Record<string, boolean>>({});

  // 2. 大纲灵感状态
  const [outlinePrompt, setOutlinePrompt] = useState('');
  const [outlineCount, setOutlineCount] = useState(4);
  const [outlineIncludeWorld, setOutlineIncludeWorld] = useState(true);
  const [outlineLoading, setOutlineLoading] = useState(false);
  const [outlineError, setOutlineError] = useState<string | null>(null);
  const [outlineBeats, setOutlineBeats] = useState<AiOutlineBeat[]>([]);
  const [addedBeatIdx, setAddedBeatIdx] = useState<Record<number, boolean>>({});

  // 3. 正文续写状态
  const [continueDirection, setContinueDirection] =
    useState<AiContinueDirection>('自然顺承推进');
  const [continueLength, setContinueLength] =
    useState<AiContinueLength>('medium');
  const [continueInstruction, setContinueInstruction] = useState('');
  const [continueIncludeWorld, setContinueIncludeWorld] = useState(true);
  const [continueLoading, setContinueLoading] = useState(false);
  const [continueError, setContinueError] = useState<string | null>(null);
  const [continueResult, setContinueResult] = useState('');
  const [continueAppended, setContinueAppended] = useState(false);

  // 4. 地图底图状态
  const [mapPrompt, setMapPrompt] = useState(MAP_PROMPT_PRESETS[0]!.prompt);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [blueprint, setBlueprint] = useState<AiMapBlueprint | null>(null);

  const hasApiReady =
    config.protocol === 'codex_cli' ||
    config.protocol === 'gemini_cli' ||
    ((config.providerPreset === 'ollama' ||
      config.providerPreset === 'custom') &&
      Boolean(config.baseUrl.trim())) ||
    Boolean(config.apiKey.trim());

  const worldContextText = useMemo(() => {
    if (entities.length === 0) return '';
    return entities
      .slice(0, 12)
      .map((ent) => `- [${ent.kind}] ${ent.name}：${ent.summary || '暂无简介'}`)
      .join('\n');
  }, [entities]);

  const existingOutlineText = useMemo(() => {
    if (chapters.length === 0) return '';
    return chapters
      .slice(-8)
      .map(
        (ch, idx) =>
          `${idx + 1}. [${ch.volumeName || '正文'}] 《${ch.title}》：${ch.summary || '（暂无摘要）'}`,
      )
      .join('\n');
  }, [chapters]);

  const activeChapterTailText = useMemo(() => {
    if (!activeChapter) return '';
    const plain = extractPlainTextFromTipTap(activeChapter.contentJson).trim();
    if (plain.length <= 1600) return plain;
    return plain.slice(-1600);
  }, [activeChapter]);

  const handleSwitchTab = (tab: AiModalTabId) => {
    setAiModalOpen(true, tab);
  };

  /* ---------- 起名 ---------- */
  const handleGenerateNames = async (offlineDemo: boolean) => {
    setNamingError(null);
    if (offlineDemo) {
      const demo = generateOfflineDemoNames({
        targetKind: namingTarget,
        style: namingStyle,
      });
      setNameResults(demo);
      showToast('已载入离线灵感词库，可直接复制或收入设定集');
      return;
    }
    setNamingLoading(true);
    try {
      const list = await generateAiNames(config, {
        targetKind: namingTarget,
        style: namingStyle,
        prompt: namingPrompt,
        count: 8,
      });
      setNameResults(list);
    } catch (err) {
      setNamingError(err instanceof Error ? err.message : String(err));
    } finally {
      setNamingLoading(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`已复制${label}`);
    } catch {
      showToast('复制失败，请手动选中复制');
    }
  };

  const handleCopyName = async (name: string) => {
    await handleCopyText(name, `「${name}」`);
    setCopiedName(name);
    setTimeout(() => {
      setCopiedName((prev) => (prev === name ? null : prev));
    }, 1500);
  };

  const handleAddNameToCodex = async (candidate: AiNameCandidate) => {
    if (namingTarget === 'title') return;
    const kind: EntityKind = namingTarget;
    const created = await createEntity({
      kind,
      name: candidate.name,
      summary: candidate.meaning,
      tags: candidate.tags,
    });
    if (created) {
      setAddedNames((prev) => ({ ...prev, [candidate.name]: true }));
      showToast(`已将「${candidate.name}」收入世界观设定集`);
    }
  };

  /* ---------- 大纲灵感 ---------- */
  const handleGenerateOutline = async (offlineDemo: boolean) => {
    setOutlineError(null);
    setAddedBeatIdx({});
    const defaultVol =
      activeChapter?.volumeName || chapters[chapters.length - 1]?.volumeName || '第一卷';

    if (offlineDemo) {
      const demo = generateOfflineDemoOutlineBeats({
        defaultVolumeName: defaultVol,
        chapterCount: outlineCount,
      });
      setOutlineBeats(demo);
      showToast('已生成离线大纲灵感示例，可一键收入章节大纲');
      return;
    }

    setOutlineLoading(true);
    try {
      const list = await generateAiOutlineBeats(config, {
        bookTitle: book?.title ?? '未命名作品',
        existingSummary: existingOutlineText,
        worldContext: outlineIncludeWorld ? worldContextText : '',
        prompt: outlinePrompt,
        chapterCount: outlineCount,
        defaultVolumeName: defaultVol,
      });
      setOutlineBeats(list);
    } catch (err) {
      setOutlineError(err instanceof Error ? err.message : String(err));
    } finally {
      setOutlineLoading(false);
    }
  };

  const handleAddBeatToOutline = async (beat: AiOutlineBeat, idx: number) => {
    const created = await createChapter(beat.volumeName);
    if (!created) return false;
    const fullSummary = beat.hook
      ? `${beat.summary}\n【章末钩子】${beat.hook}`
      : beat.summary;
    updateChapterLocal(created.id, {
      title: beat.title,
      volumeName: beat.volumeName,
      summary: fullSummary,
    });
    if (!(await persistChapter(created.id))) {
      showToast('章节写入失败，请检查本地存储');
      return false;
    }
    setAddedBeatIdx((prev) => ({ ...prev, [idx]: true }));
    showToast(`已将《${beat.title}》收入大纲目录`);
    return true;
  };

  const handleAddAllBeats = async () => {
    let added = 0;
    for (let i = 0; i < outlineBeats.length; i += 1) {
      if (addedBeatIdx[i]) continue;
      const beat = outlineBeats[i];
      if (!beat) continue;
      if (!(await handleAddBeatToOutline(beat, i))) return;
      added += 1;
    }
    if (added > 0) {
      setActiveMode('outline');
      showToast(`已批量加入 ${added} 章到故事大纲`);
    }
  };

  /* ---------- 正文续写 ---------- */
  const handleGenerateContinue = async (offlineDemo: boolean) => {
    setContinueError(null);
    setContinueAppended(false);
    if (offlineDemo) {
      setContinueResult(
        generateOfflineDemoContinuation({ direction: continueDirection }),
      );
      showToast('已生成离线续写段落，可直接追加至正文末尾');
      return;
    }

    setContinueLoading(true);
    try {
      const generated = await generateAiContinuation(config, {
        bookTitle: book?.title ?? '未命名作品',
        chapterTitle: activeChapter?.title ?? '未命名章节',
        chapterSummary: activeChapter?.summary ?? '',
        recentText: activeChapterTailText,
        worldContext: continueIncludeWorld ? worldContextText : '',
        direction: continueDirection,
        length: continueLength,
        customInstruction: continueInstruction,
      });
      setContinueResult(generated);
    } catch (err) {
      setContinueError(err instanceof Error ? err.message : String(err));
    } finally {
      setContinueLoading(false);
    }
  };

  const handleAppendContinuation = async () => {
    if (!activeChapter || !continueResult.trim()) return;
    const ok = await appendTextToChapter(activeChapter.id, continueResult);
    if (ok) {
      setContinueAppended(true);
      setActiveMode('write');
      showToast(`已将续写段落追加到《${activeChapter.title}》末尾`);
    }
  };

  /* ---------- 地图底图 ---------- */
  const handleGenerateMap = async (offlineDemo: boolean) => {
    setMapError(null);
    if (offlineDemo) {
      const demo = generateOfflineDemoMapBlueprint(mapPrompt);
      setBlueprint(demo);
      showToast(`已生成离线底图模板：${demo.title}`);
      return;
    }
    setMapLoading(true);
    try {
      const generated = await generateAiMapBlueprint(config, mapPrompt);
      setBlueprint(generated);
    } catch (err) {
      setMapError(err instanceof Error ? err.message : String(err));
    } finally {
      setMapLoading(false);
    }
  };

  const handleApplyBlueprint = (mode: 'replace' | 'append') => {
    if (!blueprint || !book?.id) return;
    const scopeKey = useMultiMapStore
      .getState()
      .getActiveDrawingScopeKey(book.id);
    applyBlueprint(
      scopeKey,
      {
        strokes: blueprint.strokes,
        stamps: blueprint.stamps,
        labels: blueprint.labels,
        hidePresetLand: blueprint.hidePresetLand,
      },
      mode,
    );
    setActiveMode('map');
    onClose();
    showToast(
      mode === 'replace'
        ? `已将「${blueprint.title}」设为当前地图底图，支持继续框选与微调`
        : `已将「${blueprint.title}」叠加至当前地图`,
    );
  };

  return (
    <AnimatePresence propagate>
      {open ? (
        <motion.div
          key="ai-studio-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.13 } }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm sm:p-6"
          style={{ backgroundColor: 'var(--bg-scrim)' }}
        >
          <motion.div
            key="ai-studio-dialog"
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[89vh] w-full max-w-[940px] flex-col overflow-hidden rounded-[24px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            {/* 顶部栏 */}
            <div
              className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-6 py-4"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: 'var(--color-lore-bg)',
                    color: 'var(--color-lore)',
                  }}
                >
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <h2
                    className="font-serif-literary m-0 text-[17px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    AI 灵感工坊
                  </h2>
                  <p
                    className="m-0 text-[12px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    支持 Gemini / Codex / DeepSeek / Ollama 与本地订阅桥接 · 覆盖起名、大纲、续写与地图底图
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSwitchTab('settings')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={{
                    backgroundColor: hasApiReady
                      ? 'var(--color-loc-bg)'
                      : 'var(--bg-subtle)',
                    color: hasApiReady
                      ? 'var(--color-loc)'
                      : 'var(--text-muted)',
                  }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: hasApiReady
                        ? 'var(--color-loc)'
                        : 'var(--text-muted)',
                    }}
                  />
                  {hasApiReady
                    ? `${config.model || '已配置模型'}`
                    : '未配置 Key（可离线试玩）'}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭 AI 灵感工坊"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 五标签导航 */}
            <div
              className="flex shrink-0 flex-wrap items-center gap-1.5 px-6 py-2.5"
              style={{
                backgroundColor: 'var(--bg-base)',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              {(
                [
                  { id: 'naming', label: 'AI 起名', icon: Wand2 },
                  { id: 'outline', label: 'AI 大纲灵感', icon: ListTree },
                  { id: 'continue', label: 'AI 正文续写', icon: Feather },
                  { id: 'map', label: 'AI 地图底图', icon: MapIcon },
                  { id: 'settings', label: '模型与订阅配置', icon: Settings2 },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSwitchTab(tab.id)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'var(--bg-surface)'
                        : 'transparent',
                      color: active
                        ? 'var(--text-primary)'
                        : 'var(--text-secondary)',
                      border: active
                        ? '1px solid var(--border-strong)'
                        : '1px solid transparent',
                      boxShadow: active ? 'var(--shadow-sm)' : 'none',
                    }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* 内容主体 */}
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              {/* ============ Tab 1: AI 起名工坊 ============ */}
              {activeTab === 'naming' ? (
                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                    <div>
                      <div
                        className="mb-1.5 text-[12px] font-medium"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        命名对象
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {NAMING_TARGETS.map((item) => {
                          const active = namingTarget === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setNamingTarget(item.id)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors"
                              style={{
                                backgroundColor: active
                                  ? 'var(--text-primary)'
                                  : 'var(--bg-subtle)',
                                color: active
                                  ? 'var(--bg-surface)'
                                  : 'var(--text-secondary)',
                              }}
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: item.accent }}
                              />
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div
                        className="mb-1.5 text-[12px] font-medium"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        文学气质 / 题材
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {NAMING_STYLES.map((st) => {
                          const active = namingStyle === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setNamingStyle(st)}
                              className="cursor-pointer rounded-full px-2.5 py-1 text-[12px] transition-colors"
                              style={{
                                backgroundColor: active
                                  ? 'var(--color-lore-bg)'
                                  : 'var(--bg-subtle)',
                                color: active
                                  ? 'var(--color-lore)'
                                  : 'var(--text-secondary)',
                                border: active
                                  ? '1px solid var(--color-lore)'
                                  : '1px solid transparent',
                              }}
                            >
                              {st}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      className="mb-1.5 block text-[12px] font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      补充要求（姓氏偏好、性别、性格意象、字数限制等，可留空）
                    </label>
                    <input
                      type="text"
                      value={namingPrompt}
                      onChange={(e) => setNamingPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !namingLoading) {
                          void handleGenerateNames(false);
                        }
                      }}
                      placeholder="例如：女性主角，姓「林」或「沈」，带海雾与静谧感，三字名"
                      className="w-full rounded-xl px-3.5 py-2.5 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={namingLoading}
                      onClick={() => void handleGenerateNames(false)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      {namingLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {namingLoading ? '正在研墨构思…' : 'AI 生成 8 个灵感名'}
                    </button>

                    <button
                      type="button"
                      disabled={namingLoading}
                      onClick={() => void handleGenerateNames(true)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <Compass className="h-3.5 w-3.5" />
                      离线灵感试玩
                    </button>
                  </div>

                  {namingError ? (
                    <div
                      className="rounded-xl px-3.5 py-2.5 text-[12.5px]"
                      style={{
                        backgroundColor: 'var(--danger-bg)',
                        color: 'var(--danger-color)',
                        border: '1px solid var(--danger-color)',
                      }}
                    >
                      {namingError}
                    </div>
                  ) : null}

                  {nameResults.length > 0 ? (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {nameResults.map((item) => {
                        const isAdded = Boolean(addedNames[item.name]);
                        return (
                          <div
                            key={item.name}
                            className="flex flex-col justify-between gap-2 rounded-2xl p-3.5"
                            style={{
                              backgroundColor: 'var(--bg-base)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <span
                                  className="font-serif-literary text-[16px] font-semibold"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {item.name}
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  {item.tags.map((tag) => (
                                    <span
                                      key={tag}
                                      className="rounded-full px-2 py-0.5 text-[10.5px]"
                                      style={{
                                        backgroundColor: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <p
                                className="mt-1.5 mb-0 text-[12px] leading-relaxed"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                {item.meaning}
                              </p>
                            </div>

                            <div className="flex items-center justify-end gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleCopyName(item.name)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px]"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  color: 'var(--text-secondary)',
                                  border: '1px solid var(--border-subtle)',
                                }}
                              >
                                {copiedName === item.name ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                {copiedName === item.name ? '已复制' : '复制'}
                              </button>

                              {namingTarget !== 'title' ? (
                                <button
                                  type="button"
                                  disabled={isAdded}
                                  onClick={() =>
                                    void handleAddNameToCodex(item)
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium disabled:opacity-65"
                                  style={{
                                    backgroundColor: isAdded
                                      ? 'var(--color-loc-bg)'
                                      : 'var(--text-primary)',
                                    color: isAdded
                                      ? 'var(--color-loc)'
                                      : 'var(--bg-surface)',
                                  }}
                                >
                                  {isAdded ? (
                                    <Check className="h-3 w-3" />
                                  ) : (
                                    <Plus className="h-3 w-3" />
                                  )}
                                  {isAdded ? '已收入设定集' : '收入设定集'}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div
                      className="rounded-2xl px-5 py-8 text-center text-[12.5px]"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px dashed var(--border-strong)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      选择对象与文学风格后点击生成；生成的角色、地点、设定名均可一键收入当前书稿的「世界观设定集」。
                    </div>
                  )}
                </div>
              ) : null}

              {/* ============ Tab 2: AI 大纲灵感 ============ */}
              {activeTab === 'outline' ? (
                <div className="flex flex-col gap-4">
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-[12px]"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span>
                      已自动参考当前作品《{book?.title ?? '未命名'}》最近{' '}
                      {Math.min(8, chapters.length)} 章脉络
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={outlineIncludeWorld}
                        onChange={(e) =>
                          setOutlineIncludeWorld(e.target.checked)
                        }
                      />
                      <span>附带世界观角色/地点设定（{entities.length} 条）</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="text-[12px] font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      生成章数：
                    </span>
                    {[3, 4, 5, 6].map((cnt) => {
                      const active = outlineCount === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setOutlineCount(cnt)}
                          className="cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium"
                          style={{
                            backgroundColor: active
                              ? 'var(--text-primary)'
                              : 'var(--bg-subtle)',
                            color: active
                              ? 'var(--bg-surface)'
                              : 'var(--text-secondary)',
                          }}
                        >
                          {cnt} 章
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label
                      className="mb-1.5 block text-[12px] font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      本阶段剧情方向、冲突点或想要埋下的伏笔
                    </label>
                    <textarea
                      rows={3}
                      value={outlinePrompt}
                      onChange={(e) => setOutlinePrompt(e.target.value)}
                      placeholder="例如：主角在海港发现旧船票线索，与同伴产生信任危机，最终在大雾封港之夜被迫登上神秘旧船…"
                      className="w-full resize-none rounded-xl px-3.5 py-2.5 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={outlineLoading}
                        onClick={() => void handleGenerateOutline(false)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--text-primary)',
                          color: 'var(--bg-surface)',
                        }}
                      >
                        {outlineLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        {outlineLoading
                          ? '正在推演剧情脉络…'
                          : `AI 生成 ${outlineCount} 章细纲灵感`}
                      </button>

                      <button
                        type="button"
                        disabled={outlineLoading}
                        onClick={() => void handleGenerateOutline(true)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-medium"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--text-secondary)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <Compass className="h-3.5 w-3.5" />
                        离线大纲试玩
                      </button>
                    </div>

                    {outlineBeats.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => void handleAddAllBeats()}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium"
                        style={{
                          backgroundColor: 'var(--color-loc)',
                          color: 'var(--bg-surface)',
                        }}
                      >
                        <BookPlus className="h-3.5 w-3.5" />
                        全部批量加入大纲
                      </button>
                    ) : null}
                  </div>

                  {outlineError ? (
                    <div
                      className="rounded-xl px-3.5 py-2.5 text-[12.5px]"
                      style={{
                        backgroundColor: 'var(--danger-bg)',
                        color: 'var(--danger-color)',
                        border: '1px solid var(--danger-color)',
                      }}
                    >
                      {outlineError}
                    </div>
                  ) : null}

                  {outlineBeats.length > 0 ? (
                    <div className="flex flex-col gap-2.5">
                      {outlineBeats.map((beat, idx) => {
                        const isAdded = Boolean(addedBeatIdx[idx]);
                        return (
                          <div
                            key={`${beat.title}-${idx}`}
                            className="flex flex-col gap-2 rounded-2xl p-4"
                            style={{
                              backgroundColor: 'var(--bg-base)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                                  style={{
                                    backgroundColor: 'var(--color-lore-bg)',
                                    color: 'var(--color-lore)',
                                  }}
                                >
                                  {beat.volumeName}
                                </span>
                                <span
                                  className="font-serif-literary text-[15px] font-semibold"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {beat.title}
                                </span>
                              </div>

                              <button
                                type="button"
                                disabled={isAdded}
                                onClick={() =>
                                  void handleAddBeatToOutline(beat, idx)
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-medium disabled:opacity-65"
                                style={{
                                  backgroundColor: isAdded
                                    ? 'var(--color-loc-bg)'
                                    : 'var(--text-primary)',
                                  color: isAdded
                                    ? 'var(--color-loc)'
                                    : 'var(--bg-surface)',
                                }}
                              >
                                {isAdded ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Plus className="h-3 w-3" />
                                )}
                                {isAdded ? '已收入大纲' : '收入大纲'}
                              </button>
                            </div>

                            <p
                              className="m-0 text-[12.5px] leading-relaxed"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {beat.summary}
                            </p>

                            <div
                              className="rounded-xl px-3 py-1.5 text-[11.5px]"
                              style={{
                                backgroundColor: 'var(--color-fs-bg)',
                                color: 'var(--color-fs)',
                              }}
                            >
                              ✦ 章末钩子：{beat.hook}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div
                      className="rounded-2xl px-5 py-8 text-center text-[12.5px]"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px dashed var(--border-strong)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      输入你的剧情构想，AI 会结合当前书稿已有章节与设定推演后续章节细纲与章末钩子，并支持一键写入大纲目录。
                    </div>
                  )}
                </div>
              ) : null}

              {/* ============ Tab 3: AI 正文续写 ============ */}
              {activeTab === 'continue' ? (
                <div className="flex flex-col gap-4">
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-[12px]"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span>
                      当前续写目标：
                      <strong style={{ color: 'var(--text-primary)' }}>
                        《{activeChapter?.title ?? '未选择章节'}》
                      </strong>
                      （已自动提取末尾 {activeChapterTailText.length} 字作为上文）
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={continueIncludeWorld}
                        onChange={(e) =>
                          setContinueIncludeWorld(e.target.checked)
                        }
                      />
                      <span>关联世界观设定</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div>
                      <div
                        className="mb-1.5 text-[12px] font-medium"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        续写笔法与方向
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {CONTINUE_DIRECTIONS.map((dir) => {
                          const active = continueDirection === dir;
                          return (
                            <button
                              key={dir}
                              type="button"
                              onClick={() => setContinueDirection(dir)}
                              className="cursor-pointer rounded-full px-2.5 py-1 text-[12px] transition-colors"
                              style={{
                                backgroundColor: active
                                  ? 'var(--text-primary)'
                                  : 'var(--bg-subtle)',
                                color: active
                                  ? 'var(--bg-surface)'
                                  : 'var(--text-secondary)',
                              }}
                            >
                              {dir}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div
                        className="mb-1.5 text-[12px] font-medium"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        续写篇幅
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {CONTINUE_LENGTHS.map((len) => {
                          const active = continueLength === len.id;
                          return (
                            <button
                              key={len.id}
                              type="button"
                              onClick={() => setContinueLength(len.id)}
                              className="cursor-pointer rounded-full px-3 py-1 text-[12px] transition-colors"
                              style={{
                                backgroundColor: active
                                  ? 'var(--color-lore-bg)'
                                  : 'var(--bg-subtle)',
                                color: active
                                  ? 'var(--color-lore)'
                                  : 'var(--text-secondary)',
                                border: active
                                  ? '1px solid var(--color-lore)'
                                  : '1px solid transparent',
                              }}
                            >
                              {len.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      className="mb-1.5 block text-[12px] font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      接下来要发生的细节指令（可选）
                    </label>
                    <input
                      type="text"
                      value={continueInstruction}
                      onChange={(e) => setContinueInstruction(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !continueLoading) {
                          void handleGenerateContinue(false);
                        }
                      }}
                      placeholder="例如：让主角注意到窗外的灯塔信号异常，先不动声色把钥匙藏进袖口"
                      className="w-full rounded-xl px-3.5 py-2.5 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={continueLoading}
                      onClick={() => void handleGenerateContinue(false)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      {continueLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Feather className="h-3.5 w-3.5" />
                      )}
                      {continueLoading ? '正在顺着文气续写…' : 'AI 生成续写段落'}
                    </button>

                    <button
                      type="button"
                      disabled={continueLoading}
                      onClick={() => void handleGenerateContinue(true)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <Compass className="h-3.5 w-3.5" />
                      离线续写试玩
                    </button>
                  </div>

                  {continueError ? (
                    <div
                      className="rounded-xl px-3.5 py-2.5 text-[12.5px]"
                      style={{
                        backgroundColor: 'var(--danger-bg)',
                        color: 'var(--danger-color)',
                        border: '1px solid var(--danger-color)',
                      }}
                    >
                      {continueError}
                    </div>
                  ) : null}

                  {continueResult ? (
                    <div
                      className="flex flex-col gap-3 rounded-2xl p-4"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className="text-[12px] font-medium"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          续写预览（可微调编辑后再追加至正文）
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText(continueResult, '续写正文')
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px]"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-secondary)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <Copy className="h-3 w-3" />
                            复制正文
                          </button>

                          <button
                            type="button"
                            disabled={!activeChapter || continueAppended}
                            onClick={() => void handleAppendContinuation()}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium disabled:opacity-65"
                            style={{
                              backgroundColor: continueAppended
                                ? 'var(--color-loc-bg)'
                                : 'var(--color-loc)',
                              color: continueAppended
                                ? 'var(--color-loc)'
                                : 'var(--bg-surface)',
                            }}
                          >
                            {continueAppended ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" />
                            )}
                            {continueAppended
                              ? '已追加到本章末尾'
                              : '一键追加到本章末尾'}
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={8}
                        value={continueResult}
                        onChange={(e) => {
                          setContinueResult(e.target.value);
                          setContinueAppended(false);
                        }}
                        className="font-serif-literary w-full resize-y rounded-xl p-3.5 text-[14px] leading-[1.85] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                  ) : (
                    <div
                      className="rounded-2xl px-5 py-8 text-center text-[12.5px]"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px dashed var(--border-strong)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      自动读取当前章节末尾正文、本章微大纲与世界观设定，无缝延续你的文风，生成后可先修改再一键追加至正文末尾。
                    </div>
                  )}
                </div>
              ) : null}

              {/* ============ Tab 4: AI 地图底图绘制 ============ */}
              {activeTab === 'map' ? (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="text-[12px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      灵感预设：
                    </span>
                    {MAP_PROMPT_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setMapPrompt(preset.prompt)}
                        className="cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] transition-colors"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--text-secondary)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div>
                    <label
                      className="mb-1.5 block text-[12px] font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      描述你想生成的地形、水域、城邦与地标分布
                    </label>
                    <textarea
                      rows={3}
                      value={mapPrompt}
                      onChange={(e) => setMapPrompt(e.target.value)}
                      placeholder="例如：群山环抱的古都，大河穿城入海，东岸有松林与遗迹…"
                      className="w-full resize-none rounded-xl px-3.5 py-2.5 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={mapLoading}
                      onClick={() => void handleGenerateMap(false)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      {mapLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {mapLoading ? '正在绘制矢量蓝图…' : 'AI 生成矢量地图底图'}
                    </button>

                    <button
                      type="button"
                      disabled={mapLoading}
                      onClick={() => void handleGenerateMap(true)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <Compass className="h-3.5 w-3.5" />
                      离线模板试玩
                    </button>
                  </div>

                  {mapError ? (
                    <div
                      className="rounded-xl px-3.5 py-2.5 text-[12.5px]"
                      style={{
                        backgroundColor: 'var(--danger-bg)',
                        color: 'var(--danger-color)',
                        border: '1px solid var(--danger-color)',
                      }}
                    >
                      {mapError}
                    </div>
                  ) : null}

                  {blueprint ? (
                    <div
                      className="flex flex-col gap-3 rounded-2xl p-4"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div
                            className="font-serif-literary text-[15px] font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {blueprint.title}
                          </div>
                          <div
                            className="text-[12px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {blueprint.summary} · 共 {blueprint.strokes.length}{' '}
                            条地形笔触、{blueprint.stamps.length} 个素材贴图、
                            {blueprint.labels.length} 处地名标注
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleApplyBlueprint('append')}
                            className="cursor-pointer rounded-full px-3 py-1.5 text-[12px] font-medium"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-secondary)',
                              border: '1px solid var(--border-strong)',
                            }}
                          >
                            叠加到当前地图
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApplyBlueprint('replace')}
                            className="cursor-pointer rounded-full px-3.5 py-1.5 text-[12px] font-medium"
                            style={{
                              backgroundColor: 'var(--color-loc)',
                              color: 'var(--bg-surface)',
                            }}
                          >
                            替换当前底图并前往编辑
                          </button>
                        </div>
                      </div>

                      <div
                        className="overflow-hidden rounded-xl"
                        style={{
                          backgroundColor: 'var(--map-ocean)',
                          border: '1px solid var(--border-strong)',
                        }}
                      >
                        <svg
                          viewBox="0 0 1200 720"
                          className="block aspect-[5/3] w-full"
                        >
                          {blueprint.strokes.map((st, idx) =>
                            renderPreviewStroke(st, idx),
                          )}
                          {blueprint.stamps.map((sp, idx) => {
                            const asset = BUILTIN_MAP_ASSETS.find(
                              (a) => a.id === sp.assetId,
                            );
                            if (!asset) return null;
                            return (
                              <g
                                key={`pv-sp-${idx}`}
                                transform={`translate(${sp.x}, ${sp.y}) rotate(${sp.rotation}) scale(${sp.scale})`}
                              >
                                {asset.renderSvg()}
                              </g>
                            );
                          })}
                          {blueprint.labels.map((lb, idx) => (
                            <text
                              key={`pv-lb-${idx}`}
                              x={lb.x}
                              y={lb.y}
                              textAnchor="middle"
                              fontSize={lb.fontSize}
                              fill="var(--map-ink)"
                              className="font-serif-literary font-semibold"
                            >
                              {lb.text}
                            </text>
                          ))}
                        </svg>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="rounded-2xl px-5 py-8 text-center text-[12.5px]"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px dashed var(--border-strong)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      AI 会生成标准矢量地形（大陆轮廓、河流湖泊、道路界线、山脉城邦贴图与地名），应用后可直接在地图编辑模式中框选、拖动、缩放或微调！
                    </div>
                  )}
                </div>
              ) : null}

              {/* ============ Tab 5: 模型与订阅配置（左分组右详情） ============ */}
              {activeTab === 'settings' ? <AiSettingsPanel /> : null}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
