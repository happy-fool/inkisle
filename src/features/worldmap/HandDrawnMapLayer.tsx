import { memo } from 'react';

interface HandDrawnMapLayerProps {
  customBgUrl: string | null;
  showPresetLand?: boolean;
}

function HandDrawnMapLayerComponent({
  customBgUrl,
  showPresetLand = true,
}: HandDrawnMapLayerProps) {
  if (customBgUrl) {
    return (
      <g>
        <rect
          x={-400}
          y={-300}
          width={2000}
          height={1320}
          fill="var(--map-sea)"
        />
        <image
          href={customBgUrl}
          x={0}
          y={0}
          width={1200}
          height={720}
          preserveAspectRatio="xMidYMid meet"
        />
        <rect
          x={0}
          y={0}
          width={1200}
          height={720}
          fill="none"
          stroke="var(--map-land-stroke)"
          strokeWidth={1.2}
          strokeDasharray="6 6"
          opacity={0.55}
        />
      </g>
    );
  }

  return (
    <g>
      {/* 海洋底色与经纬海潮暗纹 */}
      <g stroke="var(--map-contour)" fill="none" strokeWidth="1" opacity="0.68">
        <path
          d="M -160,130 Q 280,90 600,150 T 1360,120"
          strokeDasharray="4 7"
        />
        <path
          d="M -160,350 Q 340,400 700,330 T 1360,380"
          strokeDasharray="4 7"
        />
        <path
          d="M -160,570 Q 390,520 790,590 T 1360,540"
          strokeDasharray="4 7"
        />
        <line
          x1="270"
          y1="-140"
          x2="270"
          y2="880"
          strokeDasharray="2 9"
          opacity="0.5"
        />
        <line
          x1="620"
          y1="-140"
          x2="620"
          y2="880"
          strokeDasharray="2 9"
          opacity="0.5"
        />
        <line
          x1="950"
          y1="-140"
          x2="950"
          y2="880"
          strokeDasharray="2 9"
          opacity="0.5"
        />
      </g>

      {/* 陆地、海岸线、山脉、森林与预设铭文（可切换为空白海图从零绘制） */}
      {showPresetLand ? (
        <g filter="url(#ink-wobble)">
          {/* 陆地与群岛轮廓 */}
          <g
            fill="var(--map-land)"
            stroke="var(--map-land-stroke)"
            strokeWidth="2"
            strokeLinejoin="round"
          >
            {/* 灰港半岛 */}
            <path d="M 85,525 C 115,445 185,415 255,432 C 315,445 340,492 314,552 C 288,612 192,632 128,602 C 88,582 68,556 85,525 Z" />
            {/* 沉钟礁群岛 */}
            <path d="M 385,442 C 410,412 458,418 474,448 C 486,473 454,502 418,492 C 388,485 372,462 385,442 Z" />
            <path d="M 490,478 C 506,468 525,476 522,494 C 519,508 496,510 490,496 Z" />
            {/* 北境雾林与苍白高原主陆 */}
            <path d="M 375,205 C 445,140 585,118 715,142 C 845,168 985,128 1075,192 C 1142,242 1132,358 1068,422 C 1012,478 918,492 858,442 C 808,402 792,338 738,332 C 662,325 622,378 548,352 C 472,328 412,332 378,288 C 354,255 348,230 375,205 Z" />
            {/* 潮汐遗迹外岛 */}
            <path d="M 885,522 C 930,488 1015,498 1045,542 C 1070,582 1030,638 965,642 C 905,646 855,598 865,552 Z" />
          </g>

          {/* 海岸外圈水波等高线 */}
          <g
            fill="none"
            stroke="var(--map-land-stroke)"
            strokeWidth="0.9"
            opacity="0.45"
          >
            <path d="M 74,526 C 106,435 182,404 259,421 C 326,436 352,492 324,560 C 296,626 190,645 120,612 C 77,590 57,560 74,526 Z" />
            <path d="M 874,518 C 925,478 1022,490 1056,540 C 1084,584 1038,648 966,653 C 898,657 844,604 854,550 Z" />
          </g>

          {/* 手绘山脉（苍白高原） */}
          <g
            stroke="var(--map-land-stroke)"
            strokeWidth="1.4"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.88"
          >
            <path d="M 770,208 L 790,176 L 810,208 M 784,186 L 792,194 L 798,188" />
            <path d="M 815,220 L 840,180 L 865,220 M 832,193 L 842,202 L 850,194" />
            <path d="M 870,213 L 892,182 L 914,213" />
            <path d="M 895,252 L 915,226 L 935,252" />
          </g>

          {/* 手绘森林（北境雾林） */}
          <g
            stroke="var(--color-loc)"
            strokeWidth="1.2"
            fill="none"
            strokeLinecap="round"
            opacity="0.58"
          >
            <path d="M 480,224 L 486,209 L 492,224 M 486,224 L 486,229" />
            <path d="M 505,211 L 511,196 L 517,211 M 511,211 L 511,216" />
            <path d="M 528,231 L 534,216 L 540,231 M 534,231 L 534,236" />
            <path d="M 455,247 L 461,232 L 467,247 M 461,247 L 461,252" />
            <path d="M 560,217 L 566,202 L 572,217 M 566,217 L 566,222" />
            <path d="M 595,244 L 601,229 L 607,244 M 601,244 L 601,249" />
          </g>

          {/* 区域铭文 */}
          <g
            className="font-serif-literary"
            fill="var(--text-muted)"
            opacity="0.68"
            letterSpacing="0.28em"
            fontSize="13"
          >
            <text x="150" y="384">
              灰海群岛
            </text>
            <text x="478" y="182">
              北境雾林
            </text>
            <text x="805" y="158">
              苍白高原
            </text>
            <text x="582" y="544" fontStyle="italic" fontSize="12">
              沉寂海峡
            </text>
          </g>
        </g>
      ) : null}

      {/* 指南针玫瑰 */}
      <g
        transform="translate(1090, 105)"
        stroke="var(--map-land-stroke)"
        fill="none"
        opacity="0.82"
      >
        <circle cx="0" cy="0" r="24" strokeWidth="0.9" strokeDasharray="2 3" />
        <path
          d="M 0,-30 L 4,-4 L 30,0 L 4,4 L 0,30 L -4,4 L -30,0 L -4,-4 Z"
          strokeWidth="1"
          fill="var(--bg-surface)"
          fillOpacity="0.45"
        />
        <text
          x="-4"
          y="-35"
          fill="var(--text-muted)"
          stroke="none"
          fontSize="10"
          className="font-serif-literary"
        >
          N
        </text>
      </g>

      {/* 比例尺 */}
      <g transform="translate(46, 668)" stroke="var(--text-muted)" opacity="0.65">
        <line x1="0" y1="0" x2="90" y2="0" strokeWidth="1.2" />
        <line x1="0" y1="-4" x2="0" y2="4" strokeWidth="1.2" />
        <line x1="45" y1="-3" x2="45" y2="3" strokeWidth="1" />
        <line x1="90" y1="-4" x2="90" y2="4" strokeWidth="1.2" />
        <text x="0" y="-8" fill="var(--text-muted)" stroke="none" fontSize="10">
          0
        </text>
        <text x="72" y="-8" fill="var(--text-muted)" stroke="none" fontSize="10">
          100 里
        </text>
      </g>
    </g>
  );
}

export const HandDrawnMapLayer = memo(HandDrawnMapLayerComponent);
