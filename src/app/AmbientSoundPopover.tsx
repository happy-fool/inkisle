import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CloudRain, Flame, Volume2, VolumeX, Waves } from 'lucide-react';
import { NavIconTooltip } from '@/app/NavIconTooltip';
import {
  ambientAudio,
  SOUNDSCAPE_OPTIONS,
  type SoundscapeId,
} from '@/lib/ambientAudio';
import { useUiStore } from '@/stores/uiStore';

const SOUND_ICON: Record<SoundscapeId, typeof VolumeX> = {
  off: VolumeX,
  rain: CloudRain,
  tide: Waves,
  fireplace: Flame,
};

export function AmbientSoundPopover() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<SoundscapeId>(() => ambientAudio.getMode());
  const [volume, setVolume] = useState<number>(() => ambientAudio.getVolume());
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const showToast = useUiStore((state) => state.showToast);

  useEffect(() => {
    if (!open) return;
    const handleDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleSelect = (next: SoundscapeId, label: string) => {
    setMode(next);
    ambientAudio.setMode(next);
    showToast(next === 'off' ? '已关闭沉浸白噪音' : `已开启氛围音「${label}」`);
  };

  const handleVolumeChange = (next: number) => {
    setVolume(next);
    ambientAudio.setVolume(next);
  };

  const isPlaying = mode !== 'off';

  return (
    <div ref={wrapRef} className="relative">
      <NavIconTooltip
        label={isPlaying ? '白噪音：已开启' : '沉浸白噪音'}
        disabled={open}
      >
        <motion.button
          type="button"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.93 }}
          onClick={() => setOpen((prev) => !prev)}
          aria-label="沉浸写作白噪音氛围"
          className="relative hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] md:inline-flex"
          style={{
            backgroundColor:
              open || isPlaying ? 'var(--bg-subtle)' : 'transparent',
            color: isPlaying ? 'var(--color-loc)' : 'var(--text-secondary)',
          }}
        >
          {isPlaying ? (
            <Volume2 className="h-[15.5px] w-[15.5px]" strokeWidth={1.85} />
          ) : (
            <VolumeX className="h-[15.5px] w-[15.5px]" strokeWidth={1.85} />
          )}
        </motion.button>
      </NavIconTooltip>

      <AnimatePresence>
        {open ? (
          <motion.div
            key="inkisle-sound-popover"
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
            className="absolute top-[42px] right-0 z-50 w-[268px] rounded-[22px] p-3.5 backdrop-blur-xl"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="mb-2.5 flex items-center justify-between">
              <span
                className="font-serif-literary text-[14px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                沉浸氛围白噪音
              </span>
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                离线合成
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {SOUNDSCAPE_OPTIONS.map((opt) => {
                const Icon = SOUND_ICON[opt.id];
                const active = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelect(opt.id, opt.label)}
                    className="flex cursor-pointer flex-col items-start gap-1 rounded-[10px] p-2.5 text-left transition-all"
                    style={{
                      backgroundColor: active
                        ? 'var(--bg-subtle)'
                        : 'var(--bg-base)',
                      border: `1px solid ${
                        active ? 'var(--color-loc)' : 'var(--border-subtle)'
                      }`,
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <Icon
                        className="h-3.5 w-3.5"
                        style={{
                          color: active
                            ? 'var(--color-loc)'
                            : 'var(--text-secondary)',
                        }}
                      />
                      <span
                        className="text-[12px] font-medium"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {opt.label}
                      </span>
                    </div>
                    <span
                      className="text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              className="mt-3 pt-2.5"
              style={{ borderTop: '1px solid var(--border-subtle)' }}
            >
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span style={{ color: 'var(--text-secondary)' }}>氛围音量</span>
                <span
                  className="tabular-nums"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {Math.round(volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.85}
                step={0.05}
                value={volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="ink-range"
                aria-label="白噪音音量"
              />
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
