export type MapAssetCategory = 'terrain' | 'architecture' | 'nautical';

export interface BuiltinMapAsset {
  id: string;
  label: string;
  category: MapAssetCategory;
  defaultSize: number;
  renderSvg: () => React.ReactNode;
}

export interface CustomMapAsset {
  id: string;
  label: string;
  dataUrl: string;
  defaultSize: number;
  createdAt: number;
}

/**
 * 12 款莫兰迪复古手绘地图矢量素材（全部采用 CSS 主题变量，8 款主题自适应）
 * 坐标系统一以 (0, 0) 为中心，绘制范围约 [-28, 28]
 */
export const BUILTIN_MAP_ASSETS: ReadonlyArray<BuiltinMapAsset> = [
  {
    id: 'mountain',
    label: '孤峰山岳',
    category: 'terrain',
    defaultSize: 56,
    renderSvg: () => (
      <g
        fill="none"
        stroke="var(--map-ink)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M -24,18 L -4,-18 L 16,18 Z"
          fill="var(--bg-surface)"
          fillOpacity="0.45"
        />
        <path d="M -11,-5 L -4,2 L 2,-6" strokeWidth="1.4" />
        <path
          d="M 4,18 L 16,-4 L 26,18"
          fill="var(--bg-surface)"
          fillOpacity="0.3"
        />
        <path d="M -26,18 L 28,18" strokeWidth="1.2" opacity="0.6" />
      </g>
    ),
  },
  {
    id: 'peaks',
    label: '连绵山脉',
    category: 'terrain',
    defaultSize: 72,
    renderSvg: () => (
      <g
        fill="none"
        stroke="var(--map-ink)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M -30,14 L -18,-8 L -6,14" />
        <path
          d="M -14,16 L 0,-16 L 14,16"
          fill="var(--bg-surface)"
          fillOpacity="0.4"
        />
        <path d="M -6,-3 L 0,3 L 6,-4" strokeWidth="1.3" />
        <path d="M 8,14 L 20,-6 L 30,14" />
      </g>
    ),
  },
  {
    id: 'pine_forest',
    label: '松针林海',
    category: 'terrain',
    defaultSize: 56,
    renderSvg: () => (
      <g
        fill="none"
        stroke="var(--color-loc)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M -14,14 L -14,-10 M -22,6 L -14,-6 L -6,6 M -20,12 L -14,2 L -8,12"
          fill="var(--color-loc-bg)"
        />
        <path
          d="M 2,16 L 2,-16 M -8,4 L 2,-12 L 12,4 M -6,12 L 2,-2 L 10,12"
          fill="var(--color-loc-bg)"
        />
        <path
          d="M 16,14 L 16,-6 M 9,8 L 16,-4 L 23,8"
          fill="var(--color-loc-bg)"
        />
      </g>
    ),
  },
  {
    id: 'grove',
    label: '阔叶树丛',
    category: 'terrain',
    defaultSize: 54,
    renderSvg: () => (
      <g
        stroke="var(--color-loc)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="-11" cy="2" r="9" fill="var(--color-loc-bg)" />
        <circle cx="11" cy="3" r="8" fill="var(--color-loc-bg)" />
        <circle cx="0" cy="-6" r="10" fill="var(--color-loc-bg)" />
        <line x1="-11" y1="11" x2="-11" y2="17" />
        <line x1="0" y1="4" x2="0" y2="17" />
        <line x1="11" y1="11" x2="11" y2="17" />
      </g>
    ),
  },
  {
    id: 'volcano',
    label: '火山熔口',
    category: 'terrain',
    defaultSize: 58,
    renderSvg: () => (
      <g
        fill="none"
        stroke="var(--map-ink)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M -24,18 L -7,-10 L 7,-10 L 24,18 Z"
          fill="var(--bg-surface)"
          fillOpacity="0.4"
        />
        <path
          d="M -4,-10 Q -2,-2 0,-6 Q 3,-1 5,-10"
          stroke="var(--color-fs)"
          strokeWidth="1.6"
        />
        <path
          d="M -3,-14 Q -8,-22 -2,-25 Q 4,-28 8,-22 Q 14,-24 12,-17"
          stroke="var(--color-fs)"
          strokeWidth="1.4"
          strokeDasharray="3 2"
        />
      </g>
    ),
  },
  {
    id: 'waves',
    label: '海潮暗礁',
    category: 'terrain',
    defaultSize: 60,
    renderSvg: () => (
      <g
        fill="none"
        stroke="var(--color-char)"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.85"
      >
        <path d="M -24,-6 Q -18,-12 -12,-6 T 0,-6 T 12,-6 T 24,-6" />
        <path d="M -20,4 Q -14,-2 -8,4 T 4,4 T 16,4 T 26,4" />
        <path
          d="M -14,14 Q -8,8 -2,14 T 10,14 T 22,14"
          opacity="0.7"
        />
      </g>
    ),
  },
  {
    id: 'castle',
    label: '王城要塞',
    category: 'architecture',
    defaultSize: 56,
    renderSvg: () => (
      <g
        stroke="var(--map-ink)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M -18,16 L -18,-6 L -12,-6 L -12,0 L -6,0 L -6,-14 L 6,-14 L 6,0 L 12,0 L 12,-6 L 18,-6 L 18,16 Z"
          fill="var(--bg-surface)"
          fillOpacity="0.75"
        />
        <path
          d="M -4,16 L -4,6 A 4 4 0 0 1 4,6 L 4,16"
          fill="var(--map-land)"
        />
        <path d="M 0,-14 L 0,-22 L 8,-19 L 0,-16" fill="var(--color-fs)" stroke="var(--color-fs)" />
      </g>
    ),
  },
  {
    id: 'village',
    label: '城镇村落',
    category: 'architecture',
    defaultSize: 54,
    renderSvg: () => (
      <g
        stroke="var(--map-ink)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M -20,14 L -20,2 L -11,-6 L -2,2 L -2,14 Z"
          fill="var(--bg-surface)"
          fillOpacity="0.7"
        />
        <path
          d="M -1,14 L -1,-2 L 10,-12 L 21,-2 L 21,14 Z"
          fill="var(--bg-surface)"
          fillOpacity="0.82"
        />
        <rect x="7" y="4" width="6" height="10" fill="var(--color-fs-bg)" />
      </g>
    ),
  },
  {
    id: 'lighthouse',
    label: '海港灯塔',
    category: 'architecture',
    defaultSize: 54,
    renderSvg: () => (
      <g
        stroke="var(--map-ink)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M -9,18 L -5,-10 L 5,-10 L 9,18 Z"
          fill="var(--bg-surface)"
          fillOpacity="0.82"
        />
        <rect x="-6" y="-17" width="12" height="7" fill="var(--color-fs-bg)" />
        <path d="M -8,-17 L 0,-24 L 8,-17 Z" fill="var(--map-ink)" />
        <line x1="9" y1="-14" x2="20" y2="-18" stroke="var(--color-fs)" strokeDasharray="2 2" />
        <line x1="9" y1="-13" x2="22" y2="-11" stroke="var(--color-fs)" strokeDasharray="2 2" />
      </g>
    ),
  },
  {
    id: 'ruins',
    label: '古遗迹门',
    category: 'architecture',
    defaultSize: 54,
    renderSvg: () => (
      <g
        stroke="var(--color-lore)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <path
          d="M -16,16 L -16,-8 L -10,-12 L -10,16"
          fill="var(--color-lore-bg)"
        />
        <path
          d="M 10,16 L 10,-10 L 16,-6 L 16,16"
          fill="var(--color-lore-bg)"
        />
        <path d="M -19,-10 L 18,-12" strokeWidth="2.4" />
        <circle cx="0" cy="4" r="3" fill="var(--color-lore)" opacity="0.65" />
      </g>
    ),
  },
  {
    id: 'ship',
    label: '远航帆船',
    category: 'nautical',
    defaultSize: 56,
    renderSvg: () => (
      <g
        stroke="var(--map-ink)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M -18,8 L 18,8 L 12,16 L -13,16 Z"
          fill="var(--bg-surface)"
          fillOpacity="0.8"
        />
        <line x1="0" y1="8" x2="0" y2="-18" />
        <path
          d="M 0,-16 Q 14,-8 12,4 L 0,4 Z"
          fill="var(--color-char-bg)"
        />
        <path
          d="M -2,-12 Q -12,-5 -11,4 L -2,4 Z"
          fill="var(--bg-surface)"
          fillOpacity="0.7"
        />
        <path
          d="M -20,19 Q -10,16 0,19 T 20,19"
          fill="none"
          stroke="var(--color-char)"
          strokeWidth="1.2"
        />
      </g>
    ),
  },
  {
    id: 'compass',
    label: '古风罗盘',
    category: 'nautical',
    defaultSize: 64,
    renderSvg: () => (
      <g
        stroke="var(--map-ink)"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <circle cx="0" cy="0" r="18" strokeDasharray="2 3" opacity="0.75" />
        <path
          d="M 0,-24 L 4,-4 L 24,0 L 4,4 L 0,24 L -4,4 L -24,0 L -4,-4 Z"
          fill="var(--bg-surface)"
          fillOpacity="0.65"
        />
        <path d="M 0,-24 L 4,-4 L 0,0 Z" fill="var(--color-fs)" stroke="none" />
      </g>
    ),
  },
];

export const BUILTIN_MAP_ASSET_MAP = new Map(
  BUILTIN_MAP_ASSETS.map((a) => [a.id, a]),
);

/**
 * 将用户上传的 PNG / SVG / JPG / WebP 转为轻量化 DataURL（最大边 256px），便于本地持久化与实时缩放渲染
 */
export async function fileToCompactAssetDataUrl(file: File): Promise<string> {
  if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('读取 SVG 素材失败'));
        }
      };
      reader.onerror = () => reject(new Error('读取 SVG 素材失败'));
      reader.readAsDataURL(file);
    });
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法解析该图片文件'));
      el.src = objectUrl;
    });

    const maxSide = 256;
    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(16, Math.round((img.width || 128) * scale));
    const targetH = Math.max(16, Math.round((img.height || 128) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('当前环境不支持画布压缩');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
