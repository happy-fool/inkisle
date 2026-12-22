import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Compass,
  ImagePlus,
  MapPin as MapPinIcon,
  Minus,
  Paintbrush,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Route as RouteIcon,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { HandDrawnMapLayer } from '@/features/worldmap/HandDrawnMapLayer';
import {
  MapDrawingLayer,
  type MapDrawTool,
  type ShapeHandleKind,
} from '@/features/worldmap/MapDrawingLayer';
import { MapDrawingToolbar } from '@/features/worldmap/MapDrawingToolbar';
import { mapBgManager } from '@/lib/mapBgManager';
import { useBookStore } from '@/stores/bookStore';
import {
  EMPTY_BOOK_DRAWING,
  flushPendingMapDrawing,
  useMapDrawingStore,
  type MapBrushKind,
  type MapPoint,
  type MapSelectionRef,
  type MapShapeKind,
  type MapStampInstance,
  type MapStroke,
  type MapTextLabel,
} from '@/stores/mapDrawingStore';
import {
  DEFAULT_MAP_SCENE,
  makeDrawingScopeKey,
  useMultiMapStore,
  type MapSceneTab,
} from '@/stores/multiMapStore';
import { useUiStore } from '@/stores/uiStore';
import type { MapPin, MapRoute } from '@/types/schema';

interface WorldMapViewProps {
  onBeforeSwitchChapter: () => Promise<boolean>;
}

interface ViewportTransform {
  x: number;
  y: number;
  scale: number;
}

interface RenderedRouteSegment {
  key: string;
  routeId: string | null;
  fromPin: MapPin;
  toPin: MapPin;
  label: string;
  style: 'solid' | 'dashed';
  traveled: boolean;
  isCurrentLeg: boolean;
}

function makeCurvedRoutePath(
  from: { x: number; y: number },
  to: { x: number; y: number },
): { d: string; midX: number; midY: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const curveOffset = Math.min(54, dist * 0.16);
  const nx = -dy / dist;
  const ny = dx / dist;
  const cx = (from.x + to.x) / 2 + nx * curveOffset;
  const cy = (from.y + to.y) / 2 + ny * curveOffset;

  const midX = 0.25 * from.x + 0.5 * cx + 0.25 * to.x;
  const midY = 0.25 * from.y + 0.5 * cy + 0.25 * to.y;

  return {
    d: `M ${from.x} ${from.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x} ${to.y}`,
    midX,
    midY,
  };
}

export function WorldMapView({ onBeforeSwitchChapter }: WorldMapViewProps) {
  const book = useBookStore((state) => state.book);
  const chapters = useBookStore((state) => state.chapters);
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const entities = useBookStore((state) => state.entities);
  const foreshadowings = useBookStore((state) => state.foreshadowings);
  const worldMap = useBookStore((state) => state.worldMap);
  const allMapPins = useBookStore((state) => state.mapPins);
  const allMapRoutes = useBookStore((state) => state.mapRoutes);

  const multiMapsByBook = useMultiMapStore((state) => state.byBookId);
  const assignPinToScene = useMultiMapStore((state) => state.assignPinToScene);

  const rawBookId = book?.id ?? 'default';
  const mapScenes = useMemo<MapSceneTab[]>(
    () => multiMapsByBook[rawBookId]?.scenes ?? [DEFAULT_MAP_SCENE],
    [multiMapsByBook, rawBookId],
  );
  const activeSceneId =
    multiMapsByBook[rawBookId]?.activeSceneId ?? 'default';
  const activeScene =
    mapScenes.find((s) => s.id === activeSceneId) ??
    mapScenes[0] ??
    DEFAULT_MAP_SCENE;
  const pinSceneMap = useMemo<Record<string, string>>(
    () => multiMapsByBook[rawBookId]?.pinSceneMap ?? {},
    [multiMapsByBook, rawBookId],
  );

  const mapPins = useMemo(
    () =>
      allMapPins.filter(
        (p) => (pinSceneMap[p.id] ?? 'default') === activeScene.id,
      ),
    [allMapPins, pinSceneMap, activeScene.id],
  );
  const visiblePinIdSet = useMemo(
    () => new Set(mapPins.map((p) => p.id)),
    [mapPins],
  );
  const mapRoutes = useMemo(
    () =>
      allMapRoutes.filter(
        (r) =>
          visiblePinIdSet.has(r.fromPinId) && visiblePinIdSet.has(r.toPinId),
      ),
    [allMapRoutes, visiblePinIdSet],
  );

  const drawingByBook = useMapDrawingStore((state) => state.byBookId);
  const customAssets = useMapDrawingStore((state) => state.customAssets);
  const historyByBook = useMapDrawingStore((state) => state.historyByBookId);
  const setShowPresetLand = useMapDrawingStore(
    (state) => state.setShowPresetLand,
  );
  const addStroke = useMapDrawingStore((state) => state.addStroke);
  const translateStroke = useMapDrawingStore((state) => state.translateStroke);
  const updateStrokePoints = useMapDrawingStore(
    (state) => state.updateStrokePoints,
  );
  const scaleStroke = useMapDrawingStore((state) => state.scaleStroke);
  const updateStrokeStyle = useMapDrawingStore(
    (state) => state.updateStrokeStyle,
  );
  const removeStroke = useMapDrawingStore((state) => state.removeStroke);
  const translateBatch = useMapDrawingStore((state) => state.translateBatch);
  const removeBatch = useMapDrawingStore((state) => state.removeBatch);
  const addStamp = useMapDrawingStore((state) => state.addStamp);
  const updateStamp = useMapDrawingStore((state) => state.updateStamp);
  const removeStamp = useMapDrawingStore((state) => state.removeStamp);
  const addLabel = useMapDrawingStore((state) => state.addLabel);
  const updateLabel = useMapDrawingStore((state) => state.updateLabel);
  const removeLabel = useMapDrawingStore((state) => state.removeLabel);
  const clearDrawingLayer = useMapDrawingStore(
    (state) => state.clearDrawingLayer,
  );
  const undoDrawing = useMapDrawingStore((state) => state.undo);
  const redoDrawing = useMapDrawingStore((state) => state.redo);
  const addCustomAsset = useMapDrawingStore((state) => state.addCustomAsset);
  const removeCustomAsset = useMapDrawingStore(
    (state) => state.removeCustomAsset,
  );

  const bookId = makeDrawingScopeKey(rawBookId, activeScene.id);
  const drawingData = drawingByBook[bookId] ?? EMPTY_BOOK_DRAWING;
  const drawingHistory = historyByBook[bookId];
  const canUndoDrawing = (drawingHistory?.past.length ?? 0) > 0;
  const canRedoDrawing = (drawingHistory?.future.length ?? 0) > 0;

  const setActiveChapter = useBookStore((state) => state.setActiveChapter);
  const updateWorldMapBg = useBookStore((state) => state.updateWorldMapBg);
  const createMapPin = useBookStore((state) => state.createMapPin);
  const updateMapPinLocal = useBookStore((state) => state.updateMapPinLocal);
  const persistMapPin = useBookStore((state) => state.persistMapPin);
  const deleteMapPin = useBookStore((state) => state.deleteMapPin);
  const createMapRoute = useBookStore((state) => state.createMapRoute);
  const updateMapRoute = useBookStore((state) => state.updateMapRoute);
  const deleteMapRoute = useBookStore((state) => state.deleteMapRoute);
  const createEntity = useBookStore((state) => state.createEntity);

  const setActiveMode = useUiStore((state) => state.setActiveMode);
  const openDrawerAndFocus = useUiStore((state) => state.openDrawerAndFocus);
  const setAiModalOpen = useUiStore((state) => state.setAiModalOpen);
  const showToast = useUiStore((state) => state.showToast);

  // 视口缩放与平移
  const [viewport, setViewport] = useState<ViewportTransform>({
    x: 0,
    y: 0,
    scale: 1,
  });
  const [isPinPlacementMode, setIsPinPlacementMode] = useState(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);

  // 底图手绘与素材工坊状态
  const [drawingMode, setDrawingMode] = useState(false);
  const [drawTool, setDrawTool] = useState<MapDrawTool>('brush');
  const [activeBrush, setActiveBrush] = useState<MapBrushKind>('land');
  const [activeShape, setActiveShape] = useState<MapShapeKind>('freehand');
  const [brushWidth, setBrushWidth] = useState<number>(4);
  const [selectedAsset, setSelectedAsset] = useState<{
    source: 'builtin' | 'custom';
    id: string;
  }>({ source: 'builtin', id: 'mountain' });
  const [stampScale, setStampScale] = useState<number>(1);
  const [labelText, setLabelText] = useState<string>('新区域');
  const [labelFontSize, setLabelFontSize] = useState<number>(15);
  const [selectedDrawItems, setSelectedDrawItems] = useState<MapSelectionRef[]>(
    [],
  );
  const [marqueeRect, setMarqueeRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [activeDraftStroke, setActiveDraftStroke] = useState<{
    brush: MapBrushKind;
    shape: MapShapeKind;
    points: MapPoint[];
    strokeWidth: number;
  } | null>(null);
  const [cursorMapPos, setCursorMapPos] = useState<MapPoint | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);

  const marqueeOriginRef = useRef<MapPoint | null>(null);
  const shapeResizeRef = useRef<{
    strokeId: string;
    shape: MapShapeKind;
    handle: ShapeHandleKind;
    anchorX: number;
    anchorY: number;
    recordedHistory: boolean;
  } | null>(null);
  const dragDrawBatchRef = useRef<{
    items: MapSelectionRef[];
    lastX: number;
    lastY: number;
    recordedHistory: boolean;
  } | null>(null);
  const draftStrokeRef = useRef<{
    brush: MapBrushKind;
    shape: MapShapeKind;
    points: MapPoint[];
    strokeWidth: number;
  } | null>(null);

  // Story Scrubber 章节索引与自动推演播放
  const initialIndex = useMemo(() => {
    const idx = chapters.findIndex((c) => c.id === activeChapterId);
    return idx >= 0 ? idx : 0;
  }, [chapters, activeChapterId]);

  const [scrubberIndex, setScrubberIndex] = useState<number>(initialIndex);
  const [isPlaying, setIsPlaying] = useState(false);

  // 新增 / 编辑图钉弹窗状态
  const [pinModal, setPinModal] = useState<{
    mode: 'create' | 'edit';
    pinId?: string;
    x: number;
    y: number;
  } | null>(null);
  const [pinLabelInput, setPinLabelInput] = useState('');
  const [pinDescInput, setPinDescInput] = useState('');
  const [pinTypeInput, setPinTypeInput] = useState<
    'city' | 'landmark' | 'region'
  >('city');
  const [pinEntityInput, setPinEntityInput] = useState<string>('__create__');
  const [pinBindChapterInput, setPinBindChapterInput] = useState<string>('');

  // 新增 / 编辑行程路线弹窗状态
  const [routeModal, setRouteModal] = useState<{
    mode: 'create' | 'edit';
    routeId?: string;
  } | null>(null);
  const [routeFromPin, setRouteFromPin] = useState('');
  const [routeToPin, setRouteToPin] = useState('');
  const [routeChapterId, setRouteChapterId] = useState('');
  const [routeTravelNote, setRouteTravelNote] = useState('');
  const [routeStyle, setRouteStyle] = useState<'solid' | 'dashed'>('solid');

  const svgRef = useRef<SVGSVGElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  // 拖拽平移 & 拖拽图钉 & 双指缩放追踪
  const panStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  }>({
    active: false,
    moved: false,
    startClientX: 0,
    startClientY: 0,
    originX: 0,
    originY: 0,
  });

  const dragPinRef = useRef<{
    pinId: string;
    moved: boolean;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const pinchRef = useRef<{
    distance: number;
    scale: number;
  } | null>(null);

  const pinSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPinSaveIdRef = useRef<string | null>(null);

  // 保证 scrubberIndex 始终合法（当大纲删减章节时）
  useEffect(() => {
    if (chapters.length === 0) return;
    setScrubberIndex((prev) => Math.min(prev, chapters.length - 1));
  }, [chapters.length]);

  // 绘图模式快捷键：空格平移视角、Ctrl+Z 撤销、Ctrl+Y 重做
  useEffect(() => {
    if (!drawingMode) {
      setSpacePressed(false);
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';

      if (event.code === 'Space' && !inInput) {
        event.preventDefault();
        setSpacePressed(true);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && !inInput) {
        const key = event.key.toLowerCase();
        if (key === 'z' && !event.shiftKey) {
          event.preventDefault();
          if (undoDrawing(bookId)) showToast('已撤销上一步绘制');
        } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
          event.preventDefault();
          if (redoDrawing(bookId)) showToast('已重做绘制');
        }
      } else if (
        !inInput &&
        (event.key === 'Delete' || event.key === 'Backspace') &&
        selectedDrawItems.length > 0
      ) {
        event.preventDefault();
        removeBatch(bookId, selectedDrawItems);
        setSelectedDrawItems([]);
        showToast(`已删除 ${selectedDrawItems.length} 个选中元素（可撤销）`);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    drawingMode,
    bookId,
    undoDrawing,
    redoDrawing,
    removeBatch,
    selectedDrawItems,
    showToast,
  ]);

  // 加载自定义地图底图 ObjectURL
  useEffect(() => {
    let activeUrl: string | null = null;
    let cancelled = false;

    const loadBg = async () => {
      if (!worldMap?.bgImagePath) {
        setCustomBgUrl(null);
        return;
      }
      const url = await mapBgManager.loadBackgroundObjectUrl(
        worldMap.bgImagePath,
      );
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      activeUrl = url;
      setCustomBgUrl(url);
    };

    void loadBg();
    return () => {
      cancelled = true;
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
  }, [worldMap?.bgImagePath]);

  // 自动推演定时器
  useEffect(() => {
    if (!isPlaying || chapters.length <= 1) return;
    const timer = setInterval(() => {
      setScrubberIndex((prev) => {
        if (prev >= chapters.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 2200);
    return () => clearInterval(timer);
  }, [isPlaying, chapters.length]);

  // 组件卸载时刷盘图钉坐标
  useEffect(() => {
    return () => {
      flushPendingMapDrawing();
      if (pinSaveTimerRef.current) {
        clearTimeout(pinSaveTimerRef.current);
      }
      if (pendingPinSaveIdRef.current) {
        void persistMapPin(pendingPinSaveIdRef.current);
      }
    };
  }, [persistMapPin]);

  const pinMap = useMemo(
    () => new Map(mapPins.map((p) => [p.id, p])),
    [mapPins],
  );
  const locationEntities = useMemo(
    () => entities.filter((e) => e.kind === 'location'),
    [entities],
  );

  const currentChapter = chapters[scrubberIndex] ?? chapters[0] ?? null;
  const currentPin = currentChapter?.primaryPinId
    ? pinMap.get(currentChapter.primaryPinId) ?? null
    : null;

  // SVG 使用 slice 填满可视区，窄屏会裁掉左右两端。仅切章、画布尺寸变化或主动定位时跟随。
  const pinRef = useRef(currentPin);
  pinRef.current = currentPin;
  const revealLocation = useCallback((force = false) => {
    const pin = pinRef.current;
    const svg = svgRef.current;
    if (!pin || !svg) return;
    const { width, height } = svg.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = Math.max(width / 1200, height / 720);
    setViewport((prev) => {
      const x = (pin.x * prev.scale + prev.x - 600) * ratio + width / 2;
      const y = (pin.y * prev.scale + prev.y - 360) * ratio + height / 2;
      const side = Math.max(56, pin.label.length * 7 * prev.scale * ratio);
      const overlapsTools = window.innerWidth >= 768 && x > width - 130 - side && y < 330;
      if (!force && !overlapsTools && x > side && x < width - side &&
          y > 200 && y < height - 134) return prev;
      return {
        ...prev,
        x: 600 - pin.x * prev.scale,
        y: 360 - pin.y * prev.scale + Math.min(height * 0.05, 28) / ratio,
      };
    });
  }, []);

  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || drawingMode || !currentPin) return;
    revealLocation();
    const observer = new ResizeObserver(() => revealLocation());
    observer.observe(svg);
    return () => observer.disconnect();
  }, [currentPin?.id, currentChapter?.id, drawingMode, revealLocation]);

  // 计算每个图钉关联的未回收伏笔列表（通过 entityId 或在该图钉发生的章节）
  const unresolvedFsByPin = useMemo(() => {
    const map = new Map<string, typeof foreshadowings>();
    const chapterIdsByPin = new Map<string, Set<string>>();

    for (const ch of chapters) {
      if (!ch.primaryPinId) continue;
      const set = chapterIdsByPin.get(ch.primaryPinId) ?? new Set<string>();
      set.add(ch.id);
      chapterIdsByPin.set(ch.primaryPinId, set);
    }

    for (const pin of mapPins) {
      const chSet = chapterIdsByPin.get(pin.id);
      const matched = foreshadowings.filter((fs) => {
        if (fs.status === 'resolved') return false;
        const matchEntity =
          pin.entityId !== null && fs.linkedEntityIds.includes(pin.entityId);
        const matchChapter =
          fs.plantedChapterId !== null &&
          chSet !== undefined &&
          chSet.has(fs.plantedChapterId);
        return matchEntity || matchChapter;
      });
      map.set(pin.id, matched);
    }
    return map;
  }, [mapPins, chapters, foreshadowings]);

  // 动态计算时间轴推演路线（与大纲章节顺序和 primary_pin_id 实时同步！）
  const renderedRoutes: RenderedRouteSegment[] = useMemo(() => {
    const segments: RenderedRouteSegment[] = [];
    const matchedExplicitRouteIds = new Set<string>();
    const chapterIndexById = new Map(chapters.map((c, idx) => [c.id, idx]));

    // 1. 按当前章节 orderIndex 顺序推导相邻两章主发生地之间的行程轨迹
    for (let i = 1; i < chapters.length; i += 1) {
      const prevCh = chapters[i - 1];
      const currCh = chapters[i];
      if (!prevCh?.primaryPinId || !currCh?.primaryPinId) continue;
      if (prevCh.primaryPinId === currCh.primaryPinId) continue;

      const fromPin = pinMap.get(prevCh.primaryPinId);
      const toPin = pinMap.get(currCh.primaryPinId);
      if (!fromPin || !toPin) continue;

      // 优先匹配已手绘的 map_route（按相同起终点匹配）
      const explicit = mapRoutes.find(
        (r) =>
          (r.fromPinId === fromPin.id && r.toPinId === toPin.id) ||
          (r.fromPinId === toPin.id && r.toPinId === fromPin.id),
      );
      if (explicit) {
        matchedExplicitRouteIds.add(explicit.id);
      }

      segments.push({
        key: explicit ? explicit.id : `derived_${prevCh.id}_${currCh.id}`,
        routeId: explicit ? explicit.id : null,
        fromPin,
        toPin,
        label: explicit?.travelNote || currCh.title,
        style: explicit?.style ?? 'solid',
        traveled: i <= scrubberIndex,
        isCurrentLeg: i === scrubberIndex,
      });
    }

    // 2. 补充绘制未在相邻章节链中出现、但用户手动添加的额外路线
    for (const route of mapRoutes) {
      if (matchedExplicitRouteIds.has(route.id)) continue;
      const fromPin = pinMap.get(route.fromPinId);
      const toPin = pinMap.get(route.toPinId);
      if (!fromPin || !toPin) continue;

      const boundIdx = route.chapterId
        ? chapterIndexById.get(route.chapterId)
        : undefined;
      const traveled =
        boundIdx !== undefined ? boundIdx <= scrubberIndex : false;

      segments.push({
        key: route.id,
        routeId: route.id,
        fromPin,
        toPin,
        label: route.travelNote || '自定义路线',
        style: route.style,
        traveled,
        isCurrentLeg: boundIdx === scrubberIndex,
      });
    }

    return segments;
  }, [chapters, mapRoutes, pinMap, scrubberIndex]);

  // 屏幕坐标转 SVG 地图坐标 (1200x720)
  const clientToMapCoords = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const ctm = svg.getScreenCTM();
      if (!ctm) return null;
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const svgPt = pt.matrixTransform(ctm.inverse());
      return {
        x: (svgPt.x - viewport.x) / viewport.scale,
        y: (svgPt.y - viewport.y) / viewport.scale,
      };
    },
    [viewport],
  );

  const zoomAt = useCallback((factor: number) => {
    setViewport((prev) => {
      const nextScale = Math.min(3.2, Math.max(0.45, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      const cx = 600;
      const cy = 360;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  }, []);

  const resetView = useCallback(() => {
    setViewport({ x: 0, y: 0, scale: 1 });
  }, []);

  const handleWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.12 : 0.89;
    zoomAt(factor);
  };

  const handlePointerDownSvg = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 && event.button !== 1) return;

    // 鼠标中键或绘图模式下按住空格始终平移视角
    if (event.button === 1 || (drawingMode && spacePressed)) {
      panStateRef.current = {
        active: true,
        moved: false,
        startClientX: event.clientX,
        startClientY: event.clientY,
        originX: viewport.x,
        originY: viewport.y,
      };
      return;
    }

    if (drawingMode) {
      const coords = clientToMapCoords(event.clientX, event.clientY);
      if (!coords) return;

      if (drawTool === 'brush') {
        const initialStroke = {
          brush: activeBrush,
          shape: activeShape,
          points: [{ x: coords.x, y: coords.y }],
          strokeWidth: brushWidth,
        };
        draftStrokeRef.current = initialStroke;
        setActiveDraftStroke(initialStroke);
        return;
      }

      if (drawTool === 'stamp') {
        const created = addStamp(bookId, {
          assetSource: selectedAsset.source,
          assetId: selectedAsset.id,
          x: Math.round(coords.x),
          y: Math.round(coords.y),
          scale: stampScale,
          rotation: 0,
        });
        setSelectedDrawItems([{ kind: 'stamp', id: created.id }]);
        return;
      }

      if (drawTool === 'label') {
        const text = labelText.trim();
        if (!text) {
          showToast('请先在左侧工坊输入地图文字');
          return;
        }
        const created = addLabel(bookId, {
          text,
          x: Math.round(coords.x),
          y: Math.round(coords.y),
          fontSize: labelFontSize,
        });
        setSelectedDrawItems([{ kind: 'label', id: created.id }]);
        return;
      }

      if (drawTool === 'eraser') {
        return;
      }

      // select 模式下点击空白处启动拖动框选（按住空格可平移视角）
      setSelectedDrawItems([]);
      marqueeOriginRef.current = { x: coords.x, y: coords.y };
      setMarqueeRect({ x: coords.x, y: coords.y, width: 0, height: 0 });
      return;
    }

    if (isPinPlacementMode) {
      const coords = clientToMapCoords(event.clientX, event.clientY);
      if (coords) {
        setPinModal({ mode: 'create', x: coords.x, y: coords.y });
        setPinLabelInput('');
        setPinDescInput('');
        setPinTypeInput('city');
        setPinEntityInput('__create__');
        setPinBindChapterInput('');
        setIsPinPlacementMode(false);
      }
      return;
    }

    panStateRef.current = {
      active: true,
      moved: false,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX: viewport.x,
      originY: viewport.y,
    };
  };

  const handlePointerMoveSvg = (event: React.PointerEvent<SVGSVGElement>) => {
    if (drawingMode) {
      const coords = clientToMapCoords(event.clientX, event.clientY);
      if (coords) {
        setCursorMapPos(coords);
      }

      // 正在自由落笔或几何图形拖拽绘制
      if (draftStrokeRef.current && coords) {
        const shape = draftStrokeRef.current.shape;
        const pts = draftStrokeRef.current.points;
        if (shape === 'line' || shape === 'rect' || shape === 'circle') {
          const origin = pts[0]!;
          const nextStroke = {
            ...draftStrokeRef.current,
            points: [origin, { x: coords.x, y: coords.y }],
          };
          draftStrokeRef.current = nextStroke;
          setActiveDraftStroke(nextStroke);
        } else {
          const last = pts[pts.length - 1];
          if (!last || Math.hypot(coords.x - last.x, coords.y - last.y) >= 3.5) {
            const nextStroke = {
              ...draftStrokeRef.current,
              points: [...pts, { x: coords.x, y: coords.y }],
            };
            draftStrokeRef.current = nextStroke;
            setActiveDraftStroke(nextStroke);
          }
        }
        return;
      }

      // 正在拖拽方/圆/直线的角点微调尺寸
      if (shapeResizeRef.current && coords) {
        const resize = shapeResizeRef.current;
        const shouldRecord = !resize.recordedHistory;
        resize.recordedHistory = true;
        if (resize.shape === 'line') {
          const nextPts =
            resize.handle === 'start'
              ? [
                  { x: coords.x, y: coords.y },
                  { x: resize.anchorX, y: resize.anchorY },
                ]
              : [
                  { x: resize.anchorX, y: resize.anchorY },
                  { x: coords.x, y: coords.y },
                ];
          updateStrokePoints(bookId, resize.strokeId, nextPts, shouldRecord);
        } else {
          updateStrokePoints(
            bookId,
            resize.strokeId,
            [
              { x: resize.anchorX, y: resize.anchorY },
              { x: coords.x, y: coords.y },
            ],
            shouldRecord,
          );
        }
        return;
      }

      // 正在拖动框选多个元素
      if (marqueeOriginRef.current && coords) {
        const ox = marqueeOriginRef.current.x;
        const oy = marqueeOriginRef.current.y;
        setMarqueeRect({
          x: Math.min(ox, coords.x),
          y: Math.min(oy, coords.y),
          width: Math.abs(coords.x - ox),
          height: Math.abs(coords.y - oy),
        });
        return;
      }

      // 正在拖拽已落笔的单个或批量元素
      if (dragDrawBatchRef.current && coords) {
        const drag = dragDrawBatchRef.current;
        const dx = coords.x - drag.lastX;
        const dy = coords.y - drag.lastY;
        drag.lastX = coords.x;
        drag.lastY = coords.y;
        const shouldRecord = !drag.recordedHistory;
        drag.recordedHistory = true;
        if (drag.items.length === 1 && drag.items[0]?.kind === 'stroke') {
          translateStroke(bookId, drag.items[0].id, dx, dy, shouldRecord);
        } else {
          translateBatch(bookId, drag.items, dx, dy, shouldRecord);
        }
        return;
      }
    }

    // 拖拽图钉模式
    if (dragPinRef.current) {
      const coords = clientToMapCoords(event.clientX, event.clientY);
      if (!coords) return;
      const nextX = coords.x - dragPinRef.current.offsetX;
      const nextY = coords.y - dragPinRef.current.offsetY;
      dragPinRef.current.moved = true;

      const pinId = dragPinRef.current.pinId;
      updateMapPinLocal(pinId, { x: nextX, y: nextY });

      pendingPinSaveIdRef.current = pinId;
      if (pinSaveTimerRef.current) {
        clearTimeout(pinSaveTimerRef.current);
      }
      pinSaveTimerRef.current = setTimeout(() => {
        if (pendingPinSaveIdRef.current) {
          const targetId = pendingPinSaveIdRef.current;
          pendingPinSaveIdRef.current = null;
          void persistMapPin(targetId);
        }
      }, 300);
      return;
    }

    // 平移画布模式
    if (!panStateRef.current.active) return;
    const dx = event.clientX - panStateRef.current.startClientX;
    const dy = event.clientY - panStateRef.current.startClientY;
    if (Math.hypot(dx, dy) > 4) {
      panStateRef.current.moved = true;
    }

    const svg = svgRef.current;
    const rect = svg?.getBoundingClientRect();
    const scaleRatio = rect && rect.width && rect.height
      ? Math.min(1200 / rect.width, 720 / rect.height) : 1;

    setViewport((prev) => ({
      ...prev,
      x: panStateRef.current.originX + dx * scaleRatio,
      y: panStateRef.current.originY + dy * scaleRatio,
    }));
  };

  const handlePointerUpSvg = () => {
    flushPendingMapDrawing();
    if (draftStrokeRef.current) {
      const finished = draftStrokeRef.current;
      draftStrokeRef.current = null;
      setActiveDraftStroke(null);
      if (finished.points.length >= 2) {
        addStroke(bookId, finished);
      }
      return;
    }

    if (shapeResizeRef.current) {
      shapeResizeRef.current = null;
      return;
    }

    if (marqueeOriginRef.current) {
      marqueeOriginRef.current = null;
      const box = marqueeRect;
      setMarqueeRect(null);
      if (box && (box.width > 6 || box.height > 6)) {
        const x1 = box.x;
        const y1 = box.y;
        const x2 = box.x + box.width;
        const y2 = box.y + box.height;
        const hits: MapSelectionRef[] = [];

        for (const s of drawingData.strokes) {
          let sMinX = Infinity;
          let sMaxX = -Infinity;
          let sMinY = Infinity;
          let sMaxY = -Infinity;
          for (const p of s.points) {
            if (p.x < sMinX) sMinX = p.x;
            if (p.x > sMaxX) sMaxX = p.x;
            if (p.y < sMinY) sMinY = p.y;
            if (p.y > sMaxY) sMaxY = p.y;
          }
          if (sMaxX >= x1 && sMinX <= x2 && sMaxY >= y1 && sMinY <= y2) {
            hits.push({ kind: 'stroke', id: s.id });
          }
        }
        for (const st of drawingData.stamps) {
          if (st.x >= x1 - 24 && st.x <= x2 + 24 && st.y >= y1 - 24 && st.y <= y2 + 24) {
            hits.push({ kind: 'stamp', id: st.id });
          }
        }
        for (const lb of drawingData.labels) {
          if (lb.x >= x1 - 24 && lb.x <= x2 + 24 && lb.y >= y1 - 16 && lb.y <= y2 + 16) {
            hits.push({ kind: 'label', id: lb.id });
          }
        }
        setSelectedDrawItems(hits);
      }
      return;
    }

    if (dragDrawBatchRef.current) {
      dragDrawBatchRef.current = null;
      return;
    }

    if (dragPinRef.current) {
      const pinId = dragPinRef.current.pinId;
      const moved = dragPinRef.current.moved;
      dragPinRef.current = null;
      if (moved) {
        if (pinSaveTimerRef.current) {
          clearTimeout(pinSaveTimerRef.current);
          pinSaveTimerRef.current = null;
        }
        pendingPinSaveIdRef.current = null;
        void persistMapPin(pinId);
      }
      return;
    }

    if (panStateRef.current.active && !panStateRef.current.moved) {
      setSelectedPinId(null);
    }
    panStateRef.current.active = false;
  };

  // 双指触控捏合缩放
  const handleTouchStart = (event: React.TouchEvent<SVGSVGElement>) => {
    if (event.touches.length === 2) {
      const t0 = event.touches[0];
      const t1 = event.touches[1];
      if (!t0 || !t1) return;
      pinchRef.current = {
        distance: Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY),
        scale: viewport.scale,
      };
    }
  };

  const handleTouchMove = (event: React.TouchEvent<SVGSVGElement>) => {
    if (event.touches.length === 2 && pinchRef.current) {
      const t0 = event.touches[0];
      const t1 = event.touches[1];
      if (!t0 || !t1) return;
      const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      const factor = dist / (pinchRef.current.distance || 1);
      const nextScale = Math.min(
        3.2,
        Math.max(0.45, pinchRef.current.scale * factor),
      );
      setViewport((prev) => ({ ...prev, scale: nextScale }));
    }
  };

  const handleTouchEnd = () => {
    pinchRef.current = null;
  };

  const handlePinPointerDown = (
    event: React.PointerEvent<SVGGElement>,
    pin: MapPin,
  ) => {
    event.stopPropagation();
    if (isPinPlacementMode || drawingMode) return;

    const coords = clientToMapCoords(event.clientX, event.clientY);
    if (!coords) return;

    dragPinRef.current = {
      pinId: pin.id,
      moved: false,
      offsetX: coords.x - pin.x,
      offsetY: coords.y - pin.y,
    };
  };

  const startDragSelectedOrSingle = useCallback(
    (
      event: React.PointerEvent,
      ref: MapSelectionRef,
    ) => {
      event.stopPropagation();
      const coords = clientToMapCoords(event.clientX, event.clientY);
      if (!coords) return;
      const alreadyInSelection = selectedDrawItems.some(
        (i) => i.kind === ref.kind && i.id === ref.id,
      );
      const activeItems = alreadyInSelection ? selectedDrawItems : [ref];
      if (!alreadyInSelection) {
        setSelectedDrawItems(activeItems);
      }
      dragDrawBatchRef.current = {
        items: activeItems,
        lastX: coords.x,
        lastY: coords.y,
        recordedHistory: false,
      };
    },
    [clientToMapCoords, selectedDrawItems],
  );

  const handleStrokePointerDown = useCallback(
    (event: React.PointerEvent<SVGGElement>, stroke: MapStroke) => {
      startDragSelectedOrSingle(event, { kind: 'stroke', id: stroke.id });
    },
    [startDragSelectedOrSingle],
  );

  const handleShapeHandlePointerDown = useCallback(
    (
      event: React.PointerEvent<SVGCircleElement>,
      stroke: MapStroke,
      handle: ShapeHandleKind,
    ) => {
      event.stopPropagation();
      if (stroke.points.length < 2) return;
      const p0 = stroke.points[0]!;
      const p1 = stroke.points[stroke.points.length - 1]!;
      const shape: MapShapeKind = stroke.shape ?? 'rect';

      if (shape === 'line') {
        const anchor = handle === 'start' ? p1 : p0;
        shapeResizeRef.current = {
          strokeId: stroke.id,
          shape,
          handle,
          anchorX: anchor.x,
          anchorY: anchor.y,
          recordedHistory: false,
        };
        return;
      }

      const minX = Math.min(p0.x, p1.x);
      const maxX = Math.max(p0.x, p1.x);
      const minY = Math.min(p0.y, p1.y);
      const maxY = Math.max(p0.y, p1.y);
      const anchorX = handle === 'nw' || handle === 'sw' ? maxX : minX;
      const anchorY = handle === 'nw' || handle === 'ne' ? maxY : minY;

      shapeResizeRef.current = {
        strokeId: stroke.id,
        shape,
        handle,
        anchorX,
        anchorY,
        recordedHistory: false,
      };
    },
    [],
  );

  const handleStampPointerDown = useCallback(
    (event: React.PointerEvent<SVGGElement>, stamp: MapStampInstance) => {
      startDragSelectedOrSingle(event, { kind: 'stamp', id: stamp.id });
    },
    [startDragSelectedOrSingle],
  );

  const handleLabelPointerDown = useCallback(
    (event: React.PointerEvent<SVGGElement>, label: MapTextLabel) => {
      startDragSelectedOrSingle(event, { kind: 'label', id: label.id });
    },
    [startDragSelectedOrSingle],
  );

  const handlePinClick = (event: React.MouseEvent, pin: MapPin) => {
    event.stopPropagation();
    if (dragPinRef.current?.moved) return;
    setSelectedPinId(pin.id);
  };

  const handleOpenEditPin = (pin: MapPin) => {
    setPinModal({ mode: 'edit', pinId: pin.id, x: pin.x, y: pin.y });
    setPinLabelInput(pin.label);
    setPinDescInput(pin.description);
    setPinTypeInput(pin.pinType);
    setPinEntityInput(pin.entityId ?? '');
    setPinBindChapterInput('');
  };

  const handleSubmitPinModal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pinModal) return;

    let label = pinLabelInput.trim();
    let entityId: string | null = null;

    if (pinEntityInput === '__create__') {
      if (!label) {
        showToast('请输入地点图钉名称');
        return;
      }
      const createdEntity = await createEntity({
        kind: 'location',
        name: label,
        summary: pinDescInput.trim().slice(0, 24) || '世界地图坐标',
        detailsMd: pinDescInput.trim(),
      });
      entityId = createdEntity?.id ?? null;
    } else if (pinEntityInput) {
      entityId = pinEntityInput;
      if (!label) {
        label =
          locationEntities.find((e) => e.id === entityId)?.name ?? '未命名地点';
      }
    }

    if (!label) {
      showToast('请输入地点名称或选择关联地点实体');
      return;
    }

    if (pinModal.mode === 'create') {
      const created = await createMapPin({
        label,
        x: pinModal.x,
        y: pinModal.y,
        entityId,
        pinType: pinTypeInput,
        description: pinDescInput.trim(),
        bindChapterId: pinBindChapterInput || null,
      });
      if (created) {
        assignPinToScene(rawBookId, created.id, activeScene.id);
        setSelectedPinId(created.id);
        showToast(`已在「${activeScene.name}」放置图钉「${created.label}」`);
      }
    } else if (pinModal.pinId) {
      updateMapPinLocal(pinModal.pinId, {
        label,
        entityId,
        pinType: pinTypeInput,
        description: pinDescInput.trim(),
      });
      await persistMapPin(pinModal.pinId);
      showToast(`已更新图钉「${label}」`);
    }

    setPinModal(null);
  };

  const handleOpenCreateRoute = () => {
    if (mapPins.length < 2) {
      showToast('请至少先放置 2 个地图图钉再绘制行程路线');
      return;
    }
    setRouteModal({ mode: 'create' });
    setRouteFromPin(mapPins[0]?.id ?? '');
    setRouteToPin(mapPins[1]?.id ?? '');
    setRouteChapterId(currentChapter?.id ?? '');
    setRouteTravelNote('');
    setRouteStyle('solid');
  };

  const handleOpenEditRoute = (route: MapRoute) => {
    setRouteModal({ mode: 'edit', routeId: route.id });
    setRouteFromPin(route.fromPinId);
    setRouteToPin(route.toPinId);
    setRouteChapterId(route.chapterId ?? '');
    setRouteTravelNote(route.travelNote);
    setRouteStyle(route.style);
  };

  const handleSubmitRouteModal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!routeModal || !routeFromPin || !routeToPin) return;
    if (routeFromPin === routeToPin) {
      showToast('起点与终点不能为同一地点');
      return;
    }

    if (routeModal.mode === 'create') {
      const created = await createMapRoute({
        fromPinId: routeFromPin,
        toPinId: routeToPin,
        chapterId: routeChapterId || null,
        travelNote: routeTravelNote,
        style: routeStyle,
      });
      if (created) {
        showToast('已绘制新行程路线');
      }
    } else if (routeModal.routeId) {
      await updateMapRoute(routeModal.routeId, {
        fromPinId: routeFromPin,
        toPinId: routeToPin,
        chapterId: routeChapterId || null,
        travelNote: routeTravelNote,
        style: routeStyle,
      });
      showToast('行程路线已更新');
    }

    setRouteModal(null);
  };

  const handleDeleteRoute = async () => {
    if (!routeModal?.routeId) return;
    await deleteMapRoute(routeModal.routeId);
    setRouteModal(null);
    showToast('已删除该条行程路线');
  };

  const handleImportBgFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const mapId = worldMap?.id ?? 'map_default';
      const oldPath = worldMap?.bgImagePath ?? null;
      const { relativePath } = await mapBgManager.saveBackgroundFile(
        mapId,
        file,
      );
      await updateWorldMapBg(relativePath);
      if (oldPath && oldPath !== relativePath) {
        await mapBgManager.deleteBackgroundFile(oldPath);
      }
      showToast(`已导入自定义世界底图「${file.name}」`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '导入底图失败');
    }
  };

  const handleResetDefaultBg = async () => {
    if (!worldMap?.bgImagePath) return;
    const oldPath = worldMap.bgImagePath;
    await updateWorldMapBg(null);
    await mapBgManager.deleteBackgroundFile(oldPath);
    showToast('已恢复内置宣纸手绘地图');
  };

  const handleJumpToChapterWrite = async (chapterId: string) => {
    if (!(await onBeforeSwitchChapter())) return;
    setActiveChapter(chapterId);
    setActiveMode('write');
  };

  const selectedPin = selectedPinId ? pinMap.get(selectedPinId) ?? null : null;
  const selectedPinChapters = selectedPin
    ? chapters.filter((c) => c.primaryPinId === selectedPin.id)
    : [];
  const selectedPinFs = selectedPin
    ? unresolvedFsByPin.get(selectedPin.id) ?? []
    : [];

  const singleSelectedItem =
    selectedDrawItems.length === 1 ? selectedDrawItems[0]! : null;
  const selectedPlacedStroke =
    singleSelectedItem?.kind === 'stroke'
      ? drawingData.strokes.find((s) => s.id === singleSelectedItem.id) ?? null
      : null;
  const selectedPlacedStamp =
    singleSelectedItem?.kind === 'stamp'
      ? drawingData.stamps.find((s) => s.id === singleSelectedItem.id) ?? null
      : null;
  const selectedPlacedLabel =
    singleSelectedItem?.kind === 'label'
      ? drawingData.labels.find((l) => l.id === singleSelectedItem.id) ?? null
      : null;

  const cursorPreview = useMemo(() => {
    if (!drawingMode || spacePressed || !cursorMapPos) return null;
    if (drawTool === 'stamp') {
      return {
        x: cursorMapPos.x,
        y: cursorMapPos.y,
        kind: 'stamp' as const,
        assetSource: selectedAsset.source,
        assetId: selectedAsset.id,
        scale: stampScale,
      };
    }
    if (drawTool === 'label' && labelText.trim()) {
      return {
        x: cursorMapPos.x,
        y: cursorMapPos.y,
        kind: 'label' as const,
        text: labelText.trim(),
        fontSize: labelFontSize,
      };
    }
    return null;
  }, [
    drawingMode,
    spacePressed,
    cursorMapPos,
    drawTool,
    selectedAsset,
    stampScale,
    labelText,
    labelFontSize,
  ]);

  const svgCursorClass = drawingMode
    ? spacePressed
      ? 'cursor-grab active:cursor-grabbing'
      : drawTool === 'brush' || drawTool === 'stamp' || drawTool === 'label'
        ? 'cursor-crosshair'
        : drawTool === 'eraser'
          ? 'cursor-cell'
          : 'cursor-default'
    : isPinPlacementMode
      ? 'cursor-crosshair'
      : 'cursor-grab active:cursor-grabbing';

  return (
    <main
      className="relative flex flex-1 overflow-hidden select-none"
      style={{ backgroundColor: 'var(--map-sea)', touchAction: 'none' }}
    >
      {/* 主 SVG 无限缩放平移画板 */}
      <svg
        ref={svgRef}
        viewBox="0 0 1200 720"
        preserveAspectRatio="xMidYMid slice"
        onWheel={handleWheel}
        onPointerDown={handlePointerDownSvg}
        onPointerMove={handlePointerMoveSvg}
        onPointerUp={handlePointerUpSvg}
        onPointerCancel={handlePointerUpSvg}
        onPointerLeave={() => {
          setCursorMapPos(null);
          handlePointerUpSvg();
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`block h-full w-full ${svgCursorClass}`}
      >
        <g
          transform={`translate(${viewport.x.toFixed(1)}, ${viewport.y.toFixed(1)}) scale(${viewport.scale.toFixed(3)})`}
        >
          {/* 底图层：手绘宣纸地图或自定义导入底图 */}
          <HandDrawnMapLayer
            customBgUrl={customBgUrl}
            showPresetLand={drawingData.showPresetLand}
          />

          {/* 用户自绘地形、水系、古道、素材印章与地理铭文层 */}
          <MapDrawingLayer
            strokes={drawingData.strokes}
            stamps={drawingData.stamps}
            labels={drawingData.labels}
            customAssets={customAssets}
            drawingMode={drawingMode}
            activeTool={drawTool}
            activeDraftStroke={activeDraftStroke}
            selectedItems={selectedDrawItems}
            marqueeRect={marqueeRect}
            cursorPreview={cursorPreview}
            onEraseStroke={(id) => removeStroke(bookId, id)}
            onEraseStamp={(id) => removeStamp(bookId, id)}
            onEraseLabel={(id) => removeLabel(bookId, id)}
            onStrokePointerDown={handleStrokePointerDown}
            onShapeHandlePointerDown={handleShapeHandlePointerDown}
            onStampPointerDown={handleStampPointerDown}
            onLabelPointerDown={handleLabelPointerDown}
          />

          {/* 行程路径层（绘图模式下半透明退后，不干扰绘制） */}
          <g
            style={{
              opacity: drawingMode ? 0.35 : 1,
              pointerEvents: drawingMode ? 'none' : 'auto',
              transition: 'opacity 0.25s ease',
            }}
          >
            {renderedRoutes.map((seg) => {
              const { d, midX, midY } = makeCurvedRoutePath(
                seg.fromPin,
                seg.toPin,
              );
              const pillWidth = Math.max(58, seg.label.length * 10 + 18);

              return (
                <g
                  key={seg.key}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (seg.routeId) {
                      const found = mapRoutes.find((r) => r.id === seg.routeId);
                      if (found) handleOpenEditRoute(found);
                    }
                  }}
                  style={{ cursor: seg.routeId ? 'pointer' : 'default' }}
                >
                  {/* 透明加宽点击热区 */}
                  <path d={d} fill="none" stroke="transparent" strokeWidth={16} />

                  {/* 主轨迹线 */}
                  <path
                    d={d}
                    fill="none"
                    stroke={
                      seg.traveled
                        ? 'var(--map-ink)'
                        : 'var(--map-route-future)'
                    }
                    strokeWidth={seg.isCurrentLeg ? 3 : seg.traveled ? 2.4 : 1.7}
                    strokeLinecap="round"
                    strokeDasharray={
                      seg.traveled && seg.style === 'solid'
                        ? undefined
                        : '6 5'
                    }
                    opacity={seg.traveled ? 0.92 : 0.62}
                  />

                  {/* 仅突出当前行程，已走过的路线保留静态墨线 */}
                  {seg.isCurrentLeg && !drawingMode ? (
                    <path
                      d={d}
                      fill="none"
                      stroke="var(--color-loc)"
                      strokeWidth={seg.isCurrentLeg ? 2.2 : 1.5}
                      strokeLinecap="round"
                      className="ink-map-route-flow"
                      opacity={seg.isCurrentLeg ? 0.95 : 0.55}
                    />
                  ) : null}

                  {/* 行程附注胶囊 */}
                  {seg.label ? (
                    <g transform={`translate(${midX.toFixed(1)}, ${midY.toFixed(1)})`}>
                      <rect
                        x={-pillWidth / 2}
                        y={-11}
                        width={pillWidth}
                        height={22}
                        rx={11}
                        fill="var(--bg-surface)"
                        stroke={
                          seg.traveled
                            ? 'var(--border-strong)'
                            : 'var(--border-subtle)'
                        }
                        strokeWidth={1}
                        opacity={seg.traveled ? 0.96 : 0.78}
                      />
                      <text
                        x={0}
                        y={0.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="10.5"
                        fill={
                          seg.traveled
                            ? 'var(--text-primary)'
                            : 'var(--text-muted)'
                        }
                      >
                        {seg.label}
                      </text>
                    </g>
                  ) : null}
                </g>
              );
            })}
          </g>

          {/* 地点图钉层 */}
          <g
            style={{
              opacity: drawingMode ? 0.55 : 1,
              pointerEvents: drawingMode ? 'none' : 'auto',
              transition: 'opacity 0.25s ease',
            }}
          >
            {mapPins.map((pin) => {
              const isProtagonistHere = currentPin?.id === pin.id;
              const isSelected = selectedPinId === pin.id;
              const unresolvedHere = unresolvedFsByPin.get(pin.id) ?? [];
              const hasUnresolvedFs = unresolvedHere.length > 0;

              return (
                <g
                  key={pin.id}
                  transform={`translate(${pin.x}, ${pin.y})`}
                  onPointerDown={(e) => handlePinPointerDown(e, pin)}
                  onClick={(e) => handlePinClick(e, pin)}
                  style={{ cursor: 'pointer' }}
                >
                  {/* 待回收伏笔暖琥珀微光环 */}
                  {hasUnresolvedFs ? (
                    <circle
                      cx={0}
                      cy={0}
                      r={19}
                      fill="var(--color-fs-bg)"
                      stroke="var(--color-fs)"
                      strokeWidth={1.2}
                      className={isProtagonistHere || selectedPinId === pin.id ? 'ink-map-fs-glow' : undefined}
                    />
                  ) : null}

                  {/* 主角当前所在章脉冲涟漪 */}
                  {isProtagonistHere ? (
                    <>
                      <circle
                        cx={0}
                        cy={0}
                        r={13}
                        fill="none"
                        stroke="var(--color-loc)"
                        strokeWidth={2.2}
                        className="ink-map-pulse-ring"
                      />
                      <circle
                        cx={0}
                        cy={0}
                        r={12}
                        fill="var(--color-loc-bg)"
                        stroke="var(--color-loc)"
                        strokeWidth={1.5}
                      />
                    </>
                  ) : null}

                  {/* 图钉本体圆点 */}
                  <circle
                    cx={0}
                    cy={0}
                    r={isProtagonistHere || isSelected ? 7.5 : 6}
                    fill={
                      isProtagonistHere
                        ? 'var(--color-loc)'
                        : 'var(--bg-surface)'
                    }
                    stroke={
                      isSelected
                        ? 'var(--text-primary)'
                        : isProtagonistHere
                          ? 'var(--bg-surface)'
                          : 'var(--map-ink)'
                    }
                    strokeWidth={isSelected ? 2.6 : 2}
                  />

                  {/* 待回收伏笔角标 */}
                  {hasUnresolvedFs ? (
                    <text
                      x={12}
                      y={-10}
                      fontSize="11"
                      fill="var(--color-fs)"
                      fontWeight={700}
                    >
                      ✦
                    </text>
                  ) : null}

                  {/* 地名标签 */}
                  <g transform="translate(0, 22)">
                    <rect
                      x={-(Math.max(46, pin.label.length * 13 + 16) / 2)}
                      y={-11}
                      width={Math.max(46, pin.label.length * 13 + 16)}
                      height={22}
                      rx={11}
                      fill="var(--bg-glass)"
                      stroke={
                        isSelected || isProtagonistHere
                          ? 'var(--border-strong)'
                          : 'var(--border-subtle)'
                      }
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={0.5}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="12"
                      fontWeight={isProtagonistHere ? 600 : 500}
                      fill="var(--text-primary)"
                      className="font-serif-literary"
                    >
                      {pin.label}
                    </text>
                  </g>
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      {/* 左上角：绘图工坊面板（绘图模式）或 当前章节联动浮卡（多地图列表已复用左侧边栏） */}
      <AnimatePresence mode="wait">
        {drawingMode ? (
          <MapDrawingToolbar
            key="inkisle-map-drawing-toolbar"
            activeTool={drawTool}
            onSelectTool={(tool) => {
              setDrawTool(tool);
              if (tool !== 'select') setSelectedDrawItems([]);
            }}
            activeBrush={activeBrush}
            onSelectBrush={setActiveBrush}
            activeShape={activeShape}
            onSelectShape={setActiveShape}
            brushWidth={brushWidth}
            onChangeBrushWidth={setBrushWidth}
            selectedAsset={selectedAsset}
            onSelectAsset={setSelectedAsset}
            stampScale={stampScale}
            onChangeStampScale={setStampScale}
            customAssets={customAssets}
            onUploadCustomAsset={({ label, dataUrl }) => {
              const created = addCustomAsset({ label, dataUrl });
              setSelectedAsset({ source: 'custom', id: created.id });
              setDrawTool('stamp');
            }}
            onDeleteCustomAsset={(assetId) => {
              removeCustomAsset(assetId);
              if (
                selectedAsset.source === 'custom' &&
                selectedAsset.id === assetId
              ) {
                setSelectedAsset({ source: 'builtin', id: 'mountain' });
              }
              showToast('已移除该自定义素材');
            }}
            labelText={labelText}
            onChangeLabelText={setLabelText}
            labelFontSize={labelFontSize}
            onChangeLabelFontSize={setLabelFontSize}
            selectedCount={selectedDrawItems.length}
            onDeleteBatch={() => {
              if (selectedDrawItems.length === 0) return;
              const count = selectedDrawItems.length;
              removeBatch(bookId, selectedDrawItems);
              setSelectedDrawItems([]);
              showToast(`已批量删除 ${count} 个元素（可随时撤销）`);
            }}
            onClearSelection={() => setSelectedDrawItems([])}
            selectedPlacedStroke={selectedPlacedStroke}
            onUpdatePlacedStrokeStyle={(patch) => {
              if (!selectedPlacedStroke) return;
              updateStrokeStyle(bookId, selectedPlacedStroke.id, patch);
            }}
            onAdjustPlacedShapeSize={(dw, dh) => {
              if (
                !selectedPlacedStroke ||
                selectedPlacedStroke.points.length < 2
              ) {
                return;
              }
              const p0 = selectedPlacedStroke.points[0]!;
              const p1 =
                selectedPlacedStroke.points[
                  selectedPlacedStroke.points.length - 1
                ]!;
              const minX = Math.min(p0.x, p1.x);
              const maxX = Math.max(p0.x, p1.x);
              const minY = Math.min(p0.y, p1.y);
              const maxY = Math.max(p0.y, p1.y);
              const cx = (minX + maxX) / 2;
              const cy = (minY + maxY) / 2;
              const nextW = Math.max(16, maxX - minX + dw);
              const nextH = Math.max(16, maxY - minY + dh);
              updateStrokePoints(
                bookId,
                selectedPlacedStroke.id,
                [
                  { x: cx - nextW / 2, y: cy - nextH / 2 },
                  { x: cx + nextW / 2, y: cy + nextH / 2 },
                ],
                true,
              );
            }}
            onScalePlacedStroke={(factor) => {
              if (!selectedPlacedStroke) return;
              scaleStroke(bookId, selectedPlacedStroke.id, factor);
            }}
            onDeletePlacedStroke={() => {
              if (!selectedPlacedStroke) return;
              removeStroke(bookId, selectedPlacedStroke.id);
              setSelectedDrawItems([]);
            }}
            selectedPlacedStamp={selectedPlacedStamp}
            onUpdatePlacedStamp={(patch) => {
              if (!selectedPlacedStamp) return;
              updateStamp(bookId, selectedPlacedStamp.id, patch, true);
            }}
            onDeletePlacedStamp={() => {
              if (!selectedPlacedStamp) return;
              removeStamp(bookId, selectedPlacedStamp.id);
              setSelectedDrawItems([]);
            }}
            selectedPlacedLabel={selectedPlacedLabel}
            onUpdatePlacedLabel={(patch) => {
              if (!selectedPlacedLabel) return;
              updateLabel(bookId, selectedPlacedLabel.id, patch, true);
            }}
            onDeletePlacedLabel={() => {
              if (!selectedPlacedLabel) return;
              removeLabel(bookId, selectedPlacedLabel.id);
              setSelectedDrawItems([]);
            }}
            showPresetLand={drawingData.showPresetLand}
            hasCustomBgImage={Boolean(worldMap?.bgImagePath)}
            onTogglePresetLand={(show) => {
              setShowPresetLand(bookId, show);
              showToast(
                show
                  ? '已显示默认地形基底'
                  : '已切换为空白画布，可自由绘制地图',
              );
            }}
            canUndo={canUndoDrawing}
            canRedo={canRedoDrawing}
            onUndo={() => {
              if (undoDrawing(bookId)) showToast('已撤销上一步绘制');
            }}
            onRedo={() => {
              if (redoDrawing(bookId)) showToast('已重做绘制');
            }}
            onClearAll={() => {
              clearDrawingLayer(bookId);
              setSelectedDrawItems([]);
              showToast('已清空手绘层（可点击撤销恢复）');
            }}
            onOpenAiMapStudio={() => setAiModalOpen(true, 'map')}
            onCloseDrawingMode={() => {
              setDrawingMode(false);
              setSelectedDrawItems([]);
              showToast('已保存手绘底图并返回地图推演模式');
            }}
          />
        ) : currentChapter ? (
          <motion.div
            key={currentChapter.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.25 }}
            className="absolute top-3 left-3 z-10 w-[238px] max-w-[calc(100vw-72px)] rounded-[14px] p-3 backdrop-blur-md md:top-4 md:left-4 md:w-[306px] md:rounded-[16px] md:p-4"
            style={{
              backgroundColor: 'var(--bg-glass)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                进度 {scrubberIndex + 1} / {chapters.length}
              </span>
              <button
                type="button"
                disabled={!currentPin}
                title="定位本章主发生地"
                onClick={() => revealLocation(true)}
                className="inline-flex items-center gap-1 text-[12px] font-semibold enabled:cursor-pointer"
                style={{ color: 'var(--color-loc)' }}
              >
                <MapPinIcon className="h-3 w-3" />
                {currentPin?.label ?? '未绑定主发生地'}
              </button>
            </div>

            <h3
              className="font-serif-literary m-0 mb-1 text-[14px] font-semibold md:mb-1.5 md:text-[16px]"
              style={{ color: 'var(--text-primary)' }}
            >
              {currentChapter.title}
            </h3>
            <p
              className="m-0 mb-3 hidden line-clamp-3 text-[12px] leading-relaxed md:block"
              style={{ color: 'var(--text-secondary)' }}
            >
              {currentChapter.summary || '本章暂未填写微纲摘要。'}
            </p>

            <div
              className="flex items-center justify-between pt-2.5 text-[12px]"
              style={{ borderTop: '1px solid var(--border-subtle)' }}
            >
              <div
                className="flex items-center gap-3"
                style={{ color: 'var(--text-muted)' }}
              >
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: 'var(--color-loc)' }}
                  />
                  主角
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: 'var(--color-fs)' }}
                  />
                  伏笔微光
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleJumpToChapterWrite(currentChapter.id)
                }
                className="inline-flex cursor-pointer items-center gap-1 font-semibold transition-opacity hover:opacity-80"
                style={{ color: 'var(--text-primary)' }}
              >
                回到本章写作
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* 右上角：缩放工具组 + 放置图钉 + 绘制路线 + 导入自定义底图 */}
      <div className="absolute top-4 right-4 z-10 flex flex-col items-end gap-2">
        <div
          className="flex flex-col overflow-hidden rounded-[12px] backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <button
            type="button"
            onClick={() => zoomAt(1.18)}
            title="放大"
            className="flex h-9 w-9 cursor-pointer items-center justify-center transition-colors"
            style={{ color: 'var(--text-primary)' }}
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => zoomAt(0.84)}
            title="缩小"
            className="flex h-9 w-9 cursor-pointer items-center justify-center transition-colors"
            style={{
              color: 'var(--text-primary)',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={resetView}
            title="重置视角"
            className="flex h-9 w-9 cursor-pointer items-center justify-center transition-colors"
            style={{
              color: 'var(--text-primary)',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = !drawingMode;
            setDrawingMode(next);
            if (next) {
              setIsPinPlacementMode(false);
              setSelectedPinId(null);
              showToast('已进入底图绘制与素材工坊');
            }
          }}
          className="hidden h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium backdrop-blur-md transition-all md:inline-flex"
          style={{
            backgroundColor: drawingMode
              ? 'var(--color-fs)'
              : 'var(--bg-glass)',
            color: drawingMode ? 'var(--bg-surface)' : 'var(--text-primary)',
            border: `1px solid ${
              drawingMode ? 'var(--color-fs)' : 'var(--border-subtle)'
            }`,
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <Paintbrush className="h-3.5 w-3.5" />
          {drawingMode ? '绘制底图中' : '绘制底图'}
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !isPinPlacementMode;
            setIsPinPlacementMode(next);
            if (next) {
              setDrawingMode(false);
              showToast('请在地图任意位置点击以放置图钉');
            }
          }}
          className="hidden h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium backdrop-blur-md transition-all md:inline-flex"
          style={{
            backgroundColor: isPinPlacementMode
              ? 'var(--color-loc)'
              : 'var(--bg-glass)',
            color: isPinPlacementMode
              ? 'var(--bg-surface)'
              : 'var(--text-primary)',
            border: `1px solid ${
              isPinPlacementMode ? 'var(--color-loc)' : 'var(--border-subtle)'
            }`,
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <MapPinIcon className="h-3.5 w-3.5" />
          {isPinPlacementMode ? '点击地图落点…' : '+ 放置图钉'}
        </button>

        <button
          type="button"
          onClick={handleOpenCreateRoute}
          className="hidden h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium backdrop-blur-md transition-all md:inline-flex"
          style={{
            backgroundColor: 'var(--bg-glass)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <RouteIcon className="h-3.5 w-3.5" />+ 绘制路线
        </button>

        <input
          ref={bgFileInputRef}
          type="file"
          accept=".png,.svg,.jpg,.jpeg,.webp"
          onChange={(e) => void handleImportBgFile(e)}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => bgFileInputRef.current?.click()}
          className="hidden h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium backdrop-blur-md transition-all md:inline-flex"
          style={{
            backgroundColor: 'var(--bg-glass)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <ImagePlus className="h-3.5 w-3.5" />
          导入底图
        </button>

        {worldMap?.bgImagePath ? (
          <button
            type="button"
            onClick={() => void handleResetDefaultBg()}
            className="hidden h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] backdrop-blur-md md:inline-flex"
            style={{
              backgroundColor: 'var(--bg-glass)',
              color: 'var(--text-muted)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <Compass className="h-3 w-3" />
            恢复手绘底图
          </button>
        ) : null}
      </div>

      {/* 地点图钉详情浮卡 (Pin Popover) */}
      <AnimatePresence>
        {selectedPin ? (
          <motion.div
            key={selectedPin.id}
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
            className="absolute right-4 bottom-[106px] z-20 w-[308px] max-w-[calc(100vw-32px)] rounded-[16px] p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <span
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: 'var(--color-loc-bg)',
                    color: 'var(--color-loc)',
                  }}
                >
                  世界坐标 ·{' '}
                  {selectedPin.pinType === 'city'
                    ? '城镇'
                    : selectedPin.pinType === 'region'
                      ? '区域'
                      : '地标'}
                </span>
                <h4
                  className="font-serif-literary m-0 mt-1 text-[16px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {selectedPin.label}
                </h4>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleOpenEditPin(selectedPin)}
                  title="编辑图钉"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void deleteMapPin(selectedPin.id);
                    setSelectedPinId(null);
                    showToast(`已删除图钉「${selectedPin.label}」`);
                  }}
                  title="删除图钉"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                  style={{ color: 'var(--danger-color)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPinId(null)}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <p
              className="m-0 mb-3 text-[12px] leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {selectedPin.description || '暂无地理设定描述。'}
            </p>

            {selectedPin.entityId ? (
              <button
                type="button"
                onClick={() =>
                  openDrawerAndFocus('location', selectedPin.entityId!)
                }
                className="mb-3 inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--color-loc-bg)',
                  color: 'var(--color-loc)',
                }}
              >
                查看关联地点档案 →
              </button>
            ) : null}

            <div
              className="flex flex-col gap-2 pt-2.5 text-[12px]"
              style={{ borderTop: '1px solid var(--border-subtle)' }}
            >
              <div>
                <div
                  className="mb-1 text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  关联章节
                </div>
                {selectedPinChapters.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedPinChapters.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => void handleJumpToChapterWrite(ch.id)}
                        className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {ch.title}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span style={{ color: 'var(--text-muted)' }}>暂无章节绑定</span>
                )}
              </div>

              {selectedPinFs.length > 0 ? (
                <div>
                  <div
                    className="mb-1 text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    此地待回收伏笔
                  </div>
                  <div className="flex flex-col gap-1">
                    {selectedPinFs.map((fs) => (
                      <button
                        key={fs.id}
                        type="button"
                        onClick={() => openDrawerAndFocus('foreshadow', fs.id)}
                        className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[12px] font-medium"
                        style={{
                          backgroundColor: 'var(--color-fs-bg)',
                          color: 'var(--color-fs)',
                        }}
                      >
                        <Sparkles className="h-3 w-3 shrink-0" />
                        <span className="truncate">{fs.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* 底部：章节进度条 Story Scrubber 与自动推演播放 */}
      {chapters.length > 0 ? (
        <div
          className="absolute bottom-5 left-1/2 z-10 flex w-[min(660px,calc(100%-28px))] -translate-x-1/2 items-center gap-3.5 rounded-[22px] px-4 py-3 backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <motion.button
            type="button"
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.93 }}
            onClick={() => {
              if (!isPlaying && scrubberIndex >= chapters.length - 1) {
                setScrubberIndex(0);
              }
              setIsPlaying((prev) => !prev);
            }}
            title={isPlaying ? '暂停自动推演' : '自动播放剧情路线推演'}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full"
            style={{
              border: '1px solid var(--border-strong)',
              backgroundColor: isPlaying
                ? 'var(--text-primary)'
                : 'var(--bg-surface)',
              color: isPlaying ? 'var(--bg-surface)' : 'var(--text-primary)',
            }}
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5" />
            )}
          </motion.button>

          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <input
              type="range"
              min={0}
              max={Math.max(0, chapters.length - 1)}
              step={1}
              value={scrubberIndex}
              onChange={(e) => {
                setIsPlaying(false);
                setScrubberIndex(Number(e.target.value));
              }}
              className="ink-range"
              aria-label="章节进度条推演"
            />
            <div className="flex items-center justify-between gap-2 overflow-hidden text-[11px]">
              {chapters.map((ch, idx) => {
                const active = idx === scrubberIndex;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setScrubberIndex(idx);
                    }}
                    className="max-w-[130px] cursor-pointer truncate transition-colors"
                    style={{
                      color: active
                        ? 'var(--text-primary)'
                        : 'var(--text-muted)',
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    {ch.title.split(' ')[0] || `第${idx + 1}章`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* 弹窗 1：新增 / 编辑地图图钉 */}
      <AnimatePresence>
        {pinModal ? (
          <motion.div
            key="map-pin-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPinModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
            style={{ backgroundColor: 'var(--backdrop-scrim)' }}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 440, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSubmitPinModal(e)}
              className="w-full max-w-[410px] rounded-[22px] p-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div className="mb-3.5 flex items-center justify-between">
                <h3
                  className="font-serif-literary m-0 text-[16px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {pinModal.mode === 'create'
                    ? '放置世界地图图钉'
                    : '编辑地图图钉'}
                </h3>
                <button
                  type="button"
                  onClick={() => setPinModal(null)}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col gap-2.5">
                <input
                  type="text"
                  autoFocus
                  value={pinLabelInput}
                  onChange={(e) => setPinLabelInput(e.target.value)}
                  placeholder="地点名称（如：黑曜灯塔）"
                  className="w-full rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={pinEntityInput}
                    onChange={(e) => setPinEntityInput(e.target.value)}
                    className="rounded-[10px] px-2.5 py-2 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="__create__">+ 自动新建地点实体</option>
                    <option value="">不绑定实体</option>
                    {locationEntities.map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        绑定：{ent.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={pinTypeInput}
                    onChange={(e) =>
                      setPinTypeInput(
                        e.target.value as 'city' | 'landmark' | 'region',
                      )
                    }
                    className="rounded-[10px] px-2.5 py-2 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="city">城镇 / 港口</option>
                    <option value="landmark">地标 / 遗迹</option>
                    <option value="region">海域 / 区域</option>
                  </select>
                </div>

                <textarea
                  rows={2}
                  value={pinDescInput}
                  onChange={(e) => setPinDescInput(e.target.value)}
                  placeholder="简要地理与世界观设定…"
                  className="w-full resize-none rounded-[10px] px-3 py-2 text-[12px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />

                {pinModal.mode === 'create' ? (
                  <select
                    value={pinBindChapterInput}
                    onChange={(e) => setPinBindChapterInput(e.target.value)}
                    className="w-full rounded-[10px] px-2.5 py-2 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="">暂不修改章节主发生地</option>
                    {chapters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        设为「{ch.title}」主发生地
                      </option>
                    ))}
                  </select>
                ) : null}

                <div className="mt-1 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPinModal(null)}
                    className="cursor-pointer rounded-lg px-3 py-1.5 text-[12px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="cursor-pointer rounded-[10px] px-4 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--color-loc)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    {pinModal.mode === 'create' ? '放置图钉' : '保存修改'}
                  </button>
                </div>
              </div>
            </motion.form>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* 弹窗 2：绘制 / 编辑行程路线 */}
      <AnimatePresence>
        {routeModal ? (
          <motion.div
            key="map-route-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setRouteModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
            style={{ backgroundColor: 'var(--backdrop-scrim)' }}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 440, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSubmitRouteModal(e)}
              className="w-full max-w-[400px] rounded-[22px] p-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div className="mb-3.5 flex items-center justify-between">
                <h3
                  className="font-serif-literary m-0 text-[16px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {routeModal.mode === 'create'
                    ? '绘制章节行程路线'
                    : '编辑行程路线'}
                </h3>
                <button
                  type="button"
                  onClick={() => setRouteModal(null)}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={routeFromPin}
                    onChange={(e) => setRouteFromPin(e.target.value)}
                    className="rounded-[10px] px-2.5 py-2 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {mapPins.map((p) => (
                      <option key={p.id} value={p.id}>
                        起点：{p.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={routeToPin}
                    onChange={(e) => setRouteToPin(e.target.value)}
                    className="rounded-[10px] px-2.5 py-2 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {mapPins.map((p) => (
                      <option key={p.id} value={p.id}>
                        终点：{p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  type="text"
                  value={routeTravelNote}
                  onChange={(e) => setRouteTravelNote(e.target.value)}
                  placeholder="行程附注（如：海路约 3 日 / 徒步翻山）"
                  className="w-full rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />

                <select
                  value={routeChapterId}
                  onChange={(e) => setRouteChapterId(e.target.value)}
                  className="w-full rounded-[10px] px-2.5 py-2 text-[12px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">不限定关联章节</option>
                  {chapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      发生于：{ch.title}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRouteStyle('solid')}
                    className="cursor-pointer rounded-[10px] py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor:
                        routeStyle === 'solid'
                          ? 'var(--bg-subtle)'
                          : 'var(--bg-base)',
                      border: `1px solid ${
                        routeStyle === 'solid'
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)'
                      }`,
                      color: 'var(--text-primary)',
                    }}
                  >
                    ━━ 实线主路
                  </button>
                  <button
                    type="button"
                    onClick={() => setRouteStyle('dashed')}
                    className="cursor-pointer rounded-[10px] py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor:
                        routeStyle === 'dashed'
                          ? 'var(--bg-subtle)'
                          : 'var(--bg-base)',
                      border: `1px solid ${
                        routeStyle === 'dashed'
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)'
                      }`,
                      color: 'var(--text-primary)',
                    }}
                  >
                    ┄┄ 虚线暗道
                  </button>
                </div>

                <div className="mt-1 flex items-center justify-between pt-1">
                  {routeModal.mode === 'edit' ? (
                    <button
                      type="button"
                      onClick={() => void handleDeleteRoute()}
                      className="inline-flex cursor-pointer items-center gap-1 text-[12px]"
                      style={{ color: 'var(--danger-color)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除路线
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRouteModal(null)}
                      className="cursor-pointer rounded-lg px-3 py-1.5 text-[12px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      className="cursor-pointer rounded-[10px] px-4 py-1.5 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      保存路线
                    </button>
                  </div>
                </div>
              </div>
            </motion.form>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}
