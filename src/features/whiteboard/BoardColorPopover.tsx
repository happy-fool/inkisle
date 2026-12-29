import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Pipette, RotateCcw, X } from 'lucide-react';
import { WHITEBOARD_CURATED_SWATCHES } from '@/app/themes';
import {
  INSPIRATION_COLORS,
  type InspirationColorToken,
} from '@/stores/inspirationBoardStore';

const TOKEN_KEYS: ReadonlyArray<InspirationColorToken> = [
  'ink',
  'char',
  'loc',
  'lore',
  'fs',
  'stage',
];

interface BoardColorPopoverProps {
  open: boolean;
  x: number;
  y: number;
  title?: string;
  currentToken: InspirationColorToken;
  currentCustomColor?: string;
  onSelectToken: (token: InspirationColorToken) => void;
  onSelectCustomColor: (hex: string) => void;
  onResetDefault?: () => void;
  onClose: () => void;
}

export function BoardColorPopover({
  open,
  x,
  y,
  title = '白板调色盘',
  currentToken,
  currentCustomColor,
  onSelectToken,
  onSelectCustomColor,
  onResetDefault,
  onClose,
}: BoardColorPopoverProps) {
  const [hexDraft, setHexDraft] = useState(currentCustomColor ?? '');
  const nativeColorRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHexDraft(currentCustomColor ?? '');
  }, [currentCustomColor, open]);

  if (!open) return null;

  const panelW = 248;
  const panelH = 290;
  const clampedX =
    typeof window !== 'undefined'
      ? Math.max(12, Math.min(window.innerWidth - panelW - 12, x))
      : x;
  const clampedY =
    typeof window !== 'undefined'
      ? Math.max(58, Math.min(window.innerHeight - panelH - 12, y))
      : y;

  const commitHex = (raw: string) => {
    const clean = raw.trim();
    const withHash = clean.startsWith('#') ? clean : `#${clean}`;
    if (/^#[0-9a-fA-F]{6}$/.test(withHash) || /^#[0-9a-fA-F]{3}$/.test(withHash)) {
      onSelectCustomColor(withHash.toUpperCase());
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.14 }}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 flex w-[248px] flex-col gap-3 rounded-[16px] p-3.5 backdrop-blur-xl"
      style={{
        left: clampedX,
        top: clampedY,
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border-strong)',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[12px] font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          {title}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 1. 跟随主题的 6 个莫兰迪语义色 */}
      <div className="flex flex-col gap-1.5">
        <span
          className="text-[10.5px] font-medium"
          style={{ color: 'var(--text-muted)' }}
        >
          主题自适应色
        </span>
        <div className="grid grid-cols-6 gap-1.5">
          {TOKEN_KEYS.map((tk) => {
            const active = !currentCustomColor && currentToken === tk;
            return (
              <button
                key={tk}
                type="button"
                title={INSPIRATION_COLORS[tk].label}
                onClick={() => onSelectToken(tk)}
                className="relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-transform hover:scale-110"
                style={{
                  backgroundColor: INSPIRATION_COLORS[tk].color,
                  boxShadow: active
                    ? '0 0 0 2px var(--bg-surface), 0 0 0 3.5px var(--text-primary)'
                    : 'none',
                }}
              >
                {active ? (
                  <Check
                    className="h-3.5 w-3.5"
                    style={{ color: 'var(--bg-surface)' }}
                    strokeWidth={2.5}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. 16 色精选调色板 */}
      <div className="flex flex-col gap-1.5">
        <span
          className="text-[10.5px] font-medium"
          style={{ color: 'var(--text-muted)' }}
        >
          精选墨色与复古色板
        </span>
        <div className="grid grid-cols-8 gap-1.5">
          {WHITEBOARD_CURATED_SWATCHES.map((sw) => {
            const active =
              (currentCustomColor ?? '').toUpperCase() === sw.hex.toUpperCase();
            return (
              <button
                key={sw.hex}
                type="button"
                title={`${sw.label} (${sw.hex})`}
                onClick={() => {
                  setHexDraft(sw.hex);
                  onSelectCustomColor(sw.hex);
                }}
                className="h-5 w-5 cursor-pointer rounded-full transition-transform hover:scale-120"
                style={{
                  backgroundColor: sw.hex,
                  border: '1px solid var(--border-strong)',
                  boxShadow: active
                    ? '0 0 0 1.5px var(--bg-surface), 0 0 0 3px var(--text-primary)'
                    : 'none',
                }}
              />
            );
          })}
        </div>
      </div>

      {/* 3. 自定义 HEX 输入 + 色轮取色 + 恢复默认 */}
      <div className="flex items-center gap-1.5">
        <div
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 py-1"
          style={{
            backgroundColor: 'var(--bg-base)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <span
            className="h-3.5 w-3.5 shrink-0 rounded-full"
            style={{
              backgroundColor:
                currentCustomColor || INSPIRATION_COLORS[currentToken].color,
              border: '1px solid var(--border-strong)',
            }}
          />
          <input
            type="text"
            value={hexDraft}
            onChange={(e) => {
              setHexDraft(e.target.value);
              commitHex(e.target.value);
            }}
            placeholder="#Hex色值"
            className="w-full min-w-0 bg-transparent font-mono text-[11px] outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        <button
          type="button"
          onClick={() => nativeColorRef.current?.click()}
          title="展开系统无级色轮"
          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
          style={{
            backgroundColor: 'var(--bg-base)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <Pipette className="h-3.5 w-3.5" />
        </button>

        {onResetDefault ? (
          <button
            type="button"
            onClick={() => {
              setHexDraft('');
              onResetDefault();
            }}
            title="恢复默认主题色"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        ) : null}

        <input
          ref={nativeColorRef}
          type="color"
          aria-label="精细自定义取色"
          value={currentCustomColor || undefined}
          onChange={(e) => {
            setHexDraft(e.target.value.toUpperCase());
            onSelectCustomColor(e.target.value.toUpperCase());
          }}
          className="pointer-events-none fixed h-0 w-0 opacity-0"
        />
      </div>
    </motion.div>
  );
}
